import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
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


const WS_URL = `ws://127.0.0.1:${process.env.E2E_PORT ?? 4402}/api/sky/ws`;
const SHOTS = "/tmp/mp/s23/v";
type Tuple = number[];
interface CrashMsg { t: "crash"; ids: [number, number]; edge: [string, string]; at: number }

// A raw-socket pilot: poses at 10 Hz from `tick`, snapshots and crash messages kept for the test to read.
class Fake {
  id = -1;
  g = -1;
  role = "";
  peers = new Map<number, Tuple>();
  crashes: CrashMsg[] = [];
  pose: Tuple = [0, 0, 300, 0, 0, 0];
  snapAt = 0;
  private ws!: WebSocket;
  private timer: ReturnType<typeof setInterval> | undefined;
  private posing = false;
  private tick: ((f: Fake) => void) | undefined;

  static async connect(): Promise<Fake> {
    const f = new Fake();
    f.ws = new WebSocket(WS_URL);
    f.ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.t === "hi") f.id = m.id;
      else if (m.t === "snap") {
        f.g = m.g;
        f.role = m.role;
        f.snapAt = Date.now();
        f.peers = new Map((m.peers as Tuple[]).map((p) => [p[0]!, p]));
      } else if (m.t === "crash") f.crashes.push({ ...m, at: Date.now() });
    };
    await f.until(() => f.id >= 0 && f.snapAt > 0, 8000, "fake gets hi and a snapshot");
    f.timer = setInterval(() => {
      if (!f.posing || f.ws.readyState !== 1) return;
      f.tick?.(f);
      f.ws.send(JSON.stringify({ t: "pose", p: f.pose }));
    }, 100);
    return f;
  }
  async until(ok: () => boolean, ms: number, msg: string) {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) throw new Error(`timeout: ${msg}`);
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  /** Start posing; `tick` may move `pose` before each send. */
  fly(pose: Tuple, tick?: (f: Fake) => void) {
    this.pose = pose;
    this.tick = tick;
    this.posing = true;
  }
  land() {
    this.posing = false;
    this.ws.send(JSON.stringify({ t: "land" }));
  }
  close() {
    this.posing = false;
    clearInterval(this.timer);
    try { this.ws.close(); } catch { /* already closed */ }
  }
}

const hdgTo = (de: number, dn: number) => (Math.atan2(de, dn) * 180) / Math.PI;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  const fakes: Fake[] = [];
  test.afterEach(async () => {
    for (const f of fakes.splice(0)) f.close();
    for (const c of ctxs.splice(0)) await c.close().catch(() => {});
  });
  const mkFake = async () => {
    const f = await Fake.connect();
    fakes.push(f);
    return f;
  };
  // A leaving peer flies off for up to ~35 s but stays listed meanwhile.
  const LEAVE_MAX = 40_000;

  test("pilots meet, a viewer sees both, leavers fly off and rejoin", async () => {
    test.setTimeout(300_000);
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

    for (const p of [p1, p2]) await expect(p.locator("[data-crash]"), "identical spawns must not crash two fresh pilots").toHaveCount(0);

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

    // 3a. P2 releases: the peer flies off, so it stays listed after 2 s and is gone within 40 s; flying again rejoins.
    const t0 = Date.now();
    await land(p2);
    await sleep(Math.max(0, 2000 - (Date.now() - t0)));
    expect((await sky(p1)).peers, "P1 still lists the leaving P2").toContain(s2.id);
    expect((await sky(v)).peers, "V still lists the leaving P2").toContain(s2.id);
    await until(p1, (s) => s.peers.length === 0, LEAVE_MAX, "P1 drops P2 after release");
    await until(v, (s) => s.peers.length === 1 && s.peers[0] === s1.id, LEAVE_MAX, "V drops P2 after release");
    await board(p2);
    await until(p1, (s) => s.peers.length === 1, 8000, "P1 sees P2 again");
    await until(v, (s) => s.peers.length === 2, 8000, "V sees P2 again");

    // 3b. P2's tab dies: same fly-off.
    const p2id = (await sky(p2)).id;
    const t1 = Date.now();
    await p2c.close();
    await sleep(Math.max(0, 2000 - (Date.now() - t1)));
    expect((await sky(p1)).peers, "P1 still lists closed P2").toContain(p2id);
    await until(p1, (s) => !s.peers.includes(p2id), LEAVE_MAX, "P1 drops closed P2");
    await until(v, (s) => !s.peers.includes(p2id), LEAVE_MAX, "V drops closed P2");
    await expect(p1.locator("[data-crash]")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("a head-on crash blacks out the pilot, respawns at an edge, and booms for viewers", async () => {
    test.setTimeout(240_000);
    mkdirSync(SHOTS, { recursive: true });
    const errors: string[] = [];
    const p = await fly(await mk());
    p.on("pageerror", (e) => errors.push(e.message));
    await p.keyboard.press("3");
    await p.waitForTimeout(1500);
    const bid = (await sky(p)).id;
    const v = await open(await mk(), contact.anchor);
    await until(v, (s) => s.role === "view" && s.peers.includes(bid), 10_000, "V sees the browser pilot");
    await v.evaluate(() => {
      const c = document.querySelector("canvas#particles") as HTMLElement;
      const h: [number, string][] = ((window as unknown as { __hist: [number, string][] }).__hist = []);
      new MutationObserver(() => h.push([Date.now(), c.dataset.skyPeers ?? ""])).observe(c, { attributes: true, attributeFilter: ["data-sky-peers"] });
    });

    const f = await mkFake();
    await f.until(() => f.peers.has(bid), 10_000, "fake sees the browser pilot");
    const t = f.peers.get(bid)!;
    const start = [t[1]! + (t[1]! > 1500 ? -500 : 500), t[2]!, t[3]!, 0, 0, 0];
    let own: Tuple | null = null;
    f.fly(start, (self) => {
      if (self.crashes.length) { self.pose = own ??= [0, 0, 300, 0, 0, 0]; return; }
      const b = self.peers.get(bid);
      if (!b) return;
      const [de, dn, dh] = [b[1]! - self.pose[0]!, b[2]! - self.pose[1]!, b[3]! - self.pose[2]!];
      const d = Math.hypot(de, dn, dh) || 1;
      const k = Math.min(d, 25) / d;
      self.pose = [self.pose[0]! + de * k, self.pose[1]! + dn * k, self.pose[2]! + dh * k, hdgTo(de, dn), 0, 0];
    });

    const veil = p.locator("div[data-crash]");
    await veil.waitFor({ state: "attached", timeout: 30_000 });
    await p.screenshot({ path: `${SHOTS}/crash-0.jpg`, type: "jpeg", quality: 70 });
    await expect.poll(() => veil.evaluate((e) => Number((e as HTMLElement).style.opacity)), { timeout: 5000 }).toBeGreaterThan(0.9);
    await p.screenshot({ path: `${SHOTS}/crash-1.jpg`, type: "jpeg", quality: 70 });
    await expect(veil).toHaveAttribute("data-crash", "auto", { timeout: 8000 });
    await expect.poll(() => veil.evaluate((e) => Number((e as HTMLElement).style.opacity)), { timeout: 5000 }).toBeLessThan(0.5);
    await p.screenshot({ path: `${SHOTS}/crash-2.jpg`, type: "jpeg", quality: 70 });

    const c = f.crashes[0]!;
    expect(c.ids.slice().sort()).toEqual([f.id, bid].sort());
    expect(c.edge[0]).not.toBe(c.edge[1]);
    const edge = c.edge[c.ids.indexOf(bid)]!;
    // Respawn reaches the snapshots after the 2.5 s down time, near the pilot's edge at h ~250.
    await f.until(() => f.peers.has(bid) && f.peers.get(bid)![1] !== t[1], 12_000, "browser pilot is back in snapshots");
    const back = f.peers.get(bid)!;
    const line = { w: back[1]! + 1400, e: back[1]! - 2600, n: back[2]! - 1800, s: back[2]! + 3000 }[edge as "w" | "e" | "n" | "s"]!;
    expect(Math.abs(line), `respawn near the ${edge} edge: ${back}`).toBeLessThan(450);
    expect(Math.abs(back[3]! - 250), `respawn height: ${back}`).toBeLessThan(80);

    // The boom path takes both craft off the viewer's list well before a 35 s fly-off would.
    const hist = await v.evaluate(() => (window as unknown as { __hist: [number, string][] }).__hist);
    const gone = hist.find(([ts, ids]) => ts >= c.at - 200 && !ids.split(",").includes(String(bid)) && !ids.split(",").includes(String(f.id)));
    expect(gone, `viewer history ${JSON.stringify(hist.slice(-6))}`).toBeTruthy();
    expect(gone![0] - c.at, "viewer dropped both craft quickly").toBeLessThan(3500);
    expect(errors).toEqual([]);
  });

  test("a peer that lands or drops flies off: listed after 2 s, gone within 40 s", async () => {
    test.setTimeout(240_000);
    mkdirSync(SHOTS, { recursive: true });
    const p = await fly(await mk());
    await p.keyboard.press("3");
    await p.waitForTimeout(1500);
    const bid = (await sky(p)).id;
    for (const how of ["land", "close"] as const) {
      const f = await mkFake();
      await f.until(() => f.peers.has(bid), 10_000, "fake sees the browser pilot");
      const b = f.peers.get(bid)!;
      const a = (b[4]! * Math.PI) / 180;
      f.fly([b[1]! + Math.sin(a) * 150, b[2]! + Math.cos(a) * 150, b[3]!, b[4]!, 0, 0]);
      await until(p, (s) => s.peers.includes(f.id), 10_000, `browser sees the fake (${how})`);
      await p.waitForTimeout(800);
      if (how === "land") await p.screenshot({ path: `${SHOTS}/leave-0.jpg`, type: "jpeg", quality: 70 });
      const t0 = Date.now();
      if (how === "land") f.land();
      else f.close();
      await sleep(2000);
      expect((await sky(p)).peers, `still listed 2 s after ${how}`).toContain(f.id);
      if (how === "land") await p.screenshot({ path: `${SHOTS}/leave-1.jpg`, type: "jpeg", quality: 70 });
      await until(p, (s) => !s.peers.includes(f.id), LEAVE_MAX, `fake gone after ${how}`);
      expect(Date.now() - t0).toBeGreaterThan(2000);
      f.close();
    }
  });

  // The server sends a viewer or pilot up to 3 peers; the fakes read that from the wire, the browser from data-sky-peers.
  const fourPilots = async (browserLists: number) => {
    const p = await fly(await mk());
    const bid = (await sky(p)).id;
    const spot = (i: number): Tuple => [1000 + i * 300, -1500, 400, 0, 0, 0];
    const f1 = await mkFake();
    f1.fly(spot(0));
    const f2 = await mkFake();
    f2.fly(spot(1));
    await until(p, (s) => s.peers.length === 2, 10_000, "pilot sees two fakes");
    const g = (await sky(p)).group;
    const v = await open(await mk(), contact.anchor);
    await until(v, (s) => s.role === "view" && s.group === g && s.peers.length >= 2, 10_000, "viewer sees the pilots");

    const f3 = await mkFake();
    f3.fly(spot(2));
    await f1.until(() => f1.peers.size === 3, 10_000, "a fake sees the other three pilots");
    expect([...f1.peers.keys()].sort()).toEqual([bid, f2.id, f3.id].sort());
    await until(p, (s) => s.peers.length === browserLists, 10_000, `pilot lists ${browserLists} peers`);
    await until(v, (s) => s.group !== g, 10_000, "viewer leaves the full group");
    // The old group's peers fly off for a while after the flip instead of vanishing.
    await until(v, (s) => s.peers.length === 0, LEAVE_MAX, "viewer's old peers are gone");

    const f4 = await mkFake();
    f4.fly(spot(3));
    await f4.until(() => f4.role === "pilot", 8000, "fifth pilot seated");
    expect(f4.g).not.toBe(g);
    expect(f4.peers.size).toBe(0);
    await until(v, (s) => s.group === f4.g && s.peers.length === 1 && s.peers[0] === f4.id, LEAVE_MAX, "viewer sees only the fifth pilot");
    expect((await sky(p)).peers.includes(f4.id)).toBe(false);
  };

  test("a group holds four pilots; the fifth and a viewer of a full group go elsewhere", async () => {
    test.setTimeout(240_000);
    await fourPilots(2);
  });

  test.fixme("a browser pilot in a full group lists all three peers", async () => {
    // Product bug: sky-net.ts SLOTS = 2 while the server sends 3 peers (and the shader has 3 copies).
    test.setTimeout(240_000);
    await fourPilots(3);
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
