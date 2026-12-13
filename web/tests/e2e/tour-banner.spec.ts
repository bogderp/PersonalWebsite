import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
// Mirrors the fly-by landmarks' labels in formations/chicago.ts.
const NAMES = /^(Buckingham Fountain|Millennium Park|Centennial Wheel|Willis Tower|John Hancock Center|Trump Tower|Field Museum|Shedd Aquarium|Adler Planetarium|Marina City|Wrigley Building|Merchandise Mart|Art Institute|Soldier Field)$/;

const banner = (page: Page) => page.locator(".tour-banner");
const shown = (page: Page) => banner(page).evaluate((el) => (getComputedStyle(el).visibility === "visible" ? (el as HTMLElement).dataset.name ?? "" : ""));

interface Geo { name: string; phase: string; clamped: string; box: DOMRect; post: DOMRect; foot: DOMRect; copy: DOMRect; vw: number; vh: number }
const geo = (page: Page): Promise<Geo> =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".tour-banner")!;
    const r = (s: string) => el.querySelector(s)!.getBoundingClientRect().toJSON();
    return {
      name: el.dataset.name ?? "",
      phase: el.dataset.phase ?? "",
      clamped: el.dataset.clamped ?? "",
      box: r(".tb-box"),
      post: r(".tb-post"),
      foot: r(".tb-foot"),
      copy: document.querySelector('article.beat[data-camera="fly"] .beat-copy')!.getBoundingClientRect().toJSON(),
      vw: innerWidth,
      vh: innerHeight,
    };
  });
const inside = (r: DOMRect, g: Geo) => r.x >= 0 && r.y >= 0 && r.x + r.width <= g.vw && r.y + r.height <= g.vh;
const overCopy = (r: DOMRect, c: DOMRect) => r.x < c.right && r.right > c.x && r.y < c.bottom && r.bottom > c.y;

async function onBeat(page: Page, camera: "fly" | "overview") {
  await page.evaluate((c) => document.querySelector(`article.beat[data-camera="${c}"]`)!.scrollIntoView({ block: "start" }), camera);
}

test.describe("fly-by roof banner @real", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
    // A faster tour, so a named stop comes round within the test's time.
    await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(2.5)));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  });

  test("names the toured landmark on a centred post, then goes", async ({ page }) => {
    await onBeat(page, "fly");
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-flight", /.+/, { timeout: FIRST });
    let g: Geo | undefined;
    await expect
      .poll(async () => {
        g = await geo(page);
        return g.phase === "hold" && g.clamped === "false" && (await shown(page)) !== "";
      }, { timeout: 80_000, intervals: [100] })
      .toBe(true);
    g = g!;
    expect(g.name).toMatch(NAMES);
    const postX = g.post.x + g.post.width / 2;
    expect(Math.abs(g.box.x + g.box.width / 2 - postX)).toBeLessThanOrEqual(1);
    // A T, not a flag: the post meets the box's bottom edge and its foot ring sits under it.
    expect(Math.abs(g.post.y - (g.box.y + g.box.height))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(g.foot.x + g.foot.width / 2 - postX)).toBeLessThanOrEqual(1);
    expect(g.foot.y + g.foot.height / 2).toBeGreaterThan(g.post.y);
    // In view and clear of the contact copy for the whole hold, not just its first frame.
    let holds = 0;
    for (let h = g; h.name === g.name && h.phase === "hold"; h = await geo(page)) {
      expect(inside(h.box, h), `${h.name} box in view`).toBe(true);
      expect(inside(h.foot, h), `${h.name} foot in view`).toBe(true);
      expect(overCopy(h.box, h.copy), `${h.name} box clear of the copy`).toBe(false);
      holds++;
      await page.waitForTimeout(100);
    }
    expect(holds).toBeGreaterThan(2);
    await expect.poll(() => shown(page), { timeout: 20_000, intervals: [100] }).not.toBe(g.name);
  });

  test("switches look with ?banner=", async ({ page }) => {
    // Pill radius and the callout's caret tell the looks apart.
    const look = () => page.locator(".tour-banner .tb-box").evaluate((el) => `${getComputedStyle(el).borderTopLeftRadius}|${getComputedStyle(el, "::after").content}`);
    await expect(banner(page)).toHaveAttribute("data-variant", "a");
    expect(await look()).toBe("0px|none");
    await page.goto("/?banner=b");
    await expect(banner(page)).toHaveAttribute("data-variant", "b", { timeout: FIRST });
    expect(await look()).toBe("999px|none");
    await page.goto("/?banner=c");
    await expect(banner(page)).toHaveAttribute("data-variant", "c", { timeout: FIRST });
    expect(await look()).toMatch(/^0px\|""$/);
  });

  test("leaves with the beat and never shows on another one", async ({ page }) => {
    await onBeat(page, "fly");
    await expect.poll(() => shown(page), { timeout: 80_000, intervals: [100] }).toMatch(NAMES);
    await onBeat(page, "overview");
    await expect.poll(() => shown(page), { timeout: 1500, intervals: [50] }).toBe("");
    for (let i = 0; i < 20; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    for (let i = 0; i < 8; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
  });

  test("hides while the helicopter is hand-flown", async ({ page }) => {
    await onBeat(page, "fly");
    await expect(page.locator("html")).toHaveAttribute("data-egg-here", "pilot", { timeout: FIRST });
    await expect.poll(() => shown(page), { timeout: 80_000, intervals: [100] }).toMatch(NAMES);
    await expect(async () => {
      await page.keyboard.type("fly", { delay: 60 });
      await expect(page.locator("html")).toHaveAttribute("data-flying", "", { timeout: 1500 });
    }).toPass({ timeout: 30_000 });
    for (let i = 0; i < 40; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
  });
});
