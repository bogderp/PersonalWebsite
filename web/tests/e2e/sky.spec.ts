import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { stubStatus } from "./helpers/api";

// Needs the sky room API behind the preview proxy; run via the multiplayer spike.
test.skip(!process.env.SKY_E2E, "set SKY_E2E=1 with a sky API behind the preview");

const FIRST = 60_000;
const dir = join(process.env.CONTENT_DIR ?? "../content", process.env.CONTENT_SET ?? "example");
const contact = flattenStory(storySchema.parse(parse(readFileSync(join(dir, "story.yaml"), "utf8")))).find(
  (f) => f.beat.action === "contact",
)!;

interface Sky { role: string; group: number; id: number; peers: number[] }
const sky = (page: Page): Promise<Sky> =>
  page.evaluate(() => {
    const c = document.querySelector("canvas#particles") as HTMLElement | null;
    const [role = "", group = "0", id = "0"] = (c?.dataset.sky ?? "").split(":");
    const peers = (c?.dataset.skyPeers ?? "").split(",").filter(Boolean).map(Number);
    return { role, group: Number(group), id: Number(id), peers };
  });
const until = async (page: Page, ok: (s: Sky) => boolean, timeout: number, msg: string) => {
  let last: Sky | undefined;
  await expect
    .poll(async () => { await page.bringToFront(); last = await sky(page); return ok(last); }, { timeout, message: msg })
    .toBe(true)
    .catch((e) => { throw new Error(`${msg}: last data-sky ${JSON.stringify(last)}\n${e.message}`); });
};

async function open(ctx: BrowserContext, hash: string): Promise<Page> {
  const page = await ctx.newPage();
  await stubStatus(page);
  await page.goto(`/#${hash}`);
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  return page;
}

// Keys before the fly camera settles, or while a release is easing out, are ignored; retry until the egg takes.
// The first stick input takes the craft off its lap; only a hand-flown craft is shared.
async function board(page: Page) {
  await expect(async () => {
    await page.keyboard.type("fly", { delay: 60 });
    await expect(page.locator("html")).toHaveAttribute("data-flying", "", { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  await page.keyboard.down("w");
  await page.waitForTimeout(300);
  await page.keyboard.up("w");
}

async function fly(ctx: BrowserContext): Promise<Page> {
  const page = await open(ctx, contact.anchor);
  await expect(page.locator("canvas#particles")).toHaveAttribute("data-flight", /.+/, { timeout: FIRST });
  await expect(page.locator("html")).toHaveAttribute("data-egg-here", "pilot", { timeout: FIRST });
  await page.bringToFront();
  await board(page);
  return page;
}

async function land(page: Page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  if (await page.locator("html[data-flying]").count()) await page.keyboard.press("Escape");
  await expect(page.locator("html")).not.toHaveAttribute("data-flying", /.*/, { timeout: 10_000 });
}

test.describe("sky multiplayer @real", () => {
  let browser: Browser;
  const ctxs: BrowserContext[] = [];
  const mk = async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    ctxs.push(c);
    return c;
  };

  test.beforeAll(async ({ playwright }) => {
    browser = await playwright.chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  });
  test.afterAll(async () => { await browser.close(); });

  test("pilots meet, a viewer sees both, drops and rejoins, full groups split", async () => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    const p1c = await mk(), p2c = await mk(), vc = await mk();
    const p1 = await fly(p1c);
    const p2 = await fly(p2c);
    for (const p of [p1, p2]) p.on("pageerror", (e) => errors.push(e.message));

    // 1. Pilots see each other in one group.
    await until(p1, (s) => s.role === "pilot" && s.peers.length === 1, 5000, "P1 sees P2");
    await until(p2, (s) => s.role === "pilot" && s.peers.length === 1, 5000, "P2 sees P1");
    const s1 = await sky(p1), s2 = await sky(p2);
    expect(s1.group).toBe(s2.group);
    expect(s1.peers).toEqual([s2.id]);
    expect(s2.peers).toEqual([s1.id]);
    expect(s1.id).not.toBe(s2.id);

    // 2. A viewer in the same group sees both.
    const v = await open(vc, contact.anchor);
    v.on("pageerror", (e) => errors.push(e.message));
    await until(v, (s) => s.role === "view" && s.peers.length === 2, 8000, "V sees both pilots");
    const sv = await sky(v);
    expect(sv.group).toBe(s1.group);
    expect(sv.peers).toEqual([s1.id, s2.id].sort((a, b) => a - b));

    // 6. Artifact only.
    await p1.bringToFront();
    await p1.waitForTimeout(500);
    await p1.screenshot({ path: "/tmp/mp/v/p1-two-peers.jpg", type: "jpeg", quality: 80 });

    // 3a. P2 releases: dropped for P1 and V within 3 s; flying again rejoins.
    await land(p2);
    await until(p1, (s) => s.peers.length === 0, 3500, "P1 drops P2 after release");
    await until(v, (s) => s.peers.length === 1 && s.peers[0] === s1.id, 3500, "V drops P2 after release");
    await board(p2);
    await until(p1, (s) => s.peers.length === 1, 5000, "P1 sees P2 again");
    await until(v, (s) => s.peers.length === 2, 5000, "V sees P2 again");

    // 3b. P2's tab dies: same drop.
    const p2id = (await sky(p2)).id;
    await p2c.close();
    await until(p1, (s) => !s.peers.includes(p2id), 3500, "P1 drops closed P2");
    await until(v, (s) => !s.peers.includes(p2id), 3500, "V drops closed P2");

    // 4. Two more pilots fill the group (max 3); the viewer flips to a fresh group and P4 lands there.
    const g0 = (await sky(v)).group;
    expect(g0).toBe(s1.group);
    const p3 = await fly(await mk());
    const p3b = await fly(await mk());
    for (const p of [p3, p3b]) p.on("pageerror", (e) => errors.push(e.message));
    await until(p1, (s) => s.peers.length === 2, 8000, "group of three fills");
    await until(v, (s) => s.group !== g0 && s.peers.length === 0, 8000, "V flips to a new group");
    const p4 = await fly(await mk());
    p4.on("pageerror", (e) => errors.push(e.message));
    await until(p4, (s) => s.role === "pilot", 8000, "P4 is piloting");
    const s4 = await sky(p4);
    expect(s4.group).not.toBe(g0);
    expect(s4.peers).toEqual([]);
    await until(v, (s) => s.group === s4.group && s.peers.length === 1 && s.peers[0] === s4.id, 8000, "V sees only P4");
    expect(errors).toEqual([]);
  });

  test("with the API down no socket opens and the page stays quiet", async ({ browser: b }) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => {
      const W = window.WebSocket;
      (window as unknown as { __ws: number }).__ws = 0;
      window.WebSocket = class extends W {
        constructor(...a: ConstructorParameters<typeof W>) { super(...a); (window as unknown as { __ws: number }).__ws++; }
      };
    });
    let probes = 0;
    await ctx.route("**/api/sky*", (r) => { probes++; return r.abort(); });
    const errors: string[] = [];
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await stubStatus(page);
    await page.goto(`/#${contact.anchor}`);
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await page.waitForTimeout(4000);
    expect(await page.evaluate(() => (window as unknown as { __ws: number }).__ws)).toBe(0);
    expect(probes, "the client did probe the API").toBeGreaterThan(0);
    expect((await sky(page)).role).not.toBe("pilot");
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
