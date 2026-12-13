import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
// Mirrors the fly-by landmarks' labels in formations/chicago.ts.
const NAMES = /^(Buckingham Fountain|Millennium Park|Centennial Wheel|Willis Tower|John Hancock Center|Trump Tower|Field Museum|Shedd Aquarium|Adler Planetarium|Marina City|Wrigley Building|Merchandise Mart|Art Institute|Soldier Field)$/;

const banner = (page: Page) => page.locator(".tour-banner");
const shown = (page: Page) => banner(page).evaluate((el) => (getComputedStyle(el).visibility === "visible" ? (el as HTMLElement).dataset.name ?? "" : ""));

interface Geo { name: string; phase: string; clamped: string; box: DOMRect; post: DOMRect; foot: DOMRect; copy: DOMRect }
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
    };
  });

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
    // Never over the contact copy.
    const overlaps = g.box.x < g.copy.right && g.box.right > g.copy.x && g.box.y < g.copy.bottom && g.box.bottom > g.copy.y;
    expect(overlaps).toBe(false);
    await expect.poll(() => shown(page), { timeout: 20_000, intervals: [100] }).not.toBe(g.name);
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
