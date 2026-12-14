import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
// Mirrors the fly-by landmarks' labels in formations/chicago.ts.
const NAMES = /^(Buckingham Fountain|Millennium Park|Centennial Wheel|Willis Tower|John Hancock Center|Trump Tower|Field Museum|Shedd Aquarium|Adler Planetarium|Marina City|Wrigley Building|Merchandise Mart|Art Institute|Soldier Field)$/;
// The one documented exception: towers stand between the camera and the whole building for the whole pass.

const banner = (page: Page) => page.locator(".tour-banner:not([data-probe])");
const shown = (page: Page) =>
  banner(page).evaluateAll((els) => els.map((el) => (getComputedStyle(el).visibility === "visible" ? (el as HTMLElement).dataset.name ?? "" : "")).find(Boolean) ?? "");

interface Tg { key: string; name: string; kind: string; phase: string; lead: boolean; box: DOMRect; foot: DOMRect }
interface Geo { arrived: string; t: number; shot: string; tags: Tg[]; copy: DOMRect; header: DOMRect; vw: number; vh: number }
const geo = (page: Page): Promise<Geo> =>
  page.evaluate(() => {
    const tags = [...document.querySelectorAll<HTMLElement>(".tour-banner:not([data-probe])")]
      .filter((el) => getComputedStyle(el).visibility === "visible" && !!el.dataset.name)
      .map((el) => ({
        key: el.dataset.key ?? "",
        name: el.dataset.name ?? "",
        kind: el.dataset.kind ?? "",
        phase: el.dataset.phase ?? "",
        lead: el.dataset.lead === "1",
        box: el.querySelector(".tb-box")!.getBoundingClientRect().toJSON(),
        foot: el.querySelector(".tb-foot")!.getBoundingClientRect().toJSON(),
      }));
    return {
      arrived: document.querySelector<HTMLElement>(".tour-banner[data-probe]")?.dataset.arrived ?? "",
      t: Number(document.querySelector<HTMLElement>(".tour-banner[data-probe]")?.dataset.t ?? 0),
      shot: document.querySelector<HTMLElement>("canvas#particles")!.dataset.shot ?? "",
      tags,
      copy: document.querySelector('article.beat[data-camera="fly"] .beat-copy')!.getBoundingClientRect().toJSON(),
      header: document.querySelector(".site-header")!.getBoundingClientRect().toJSON(),
      vw: innerWidth,
      vh: innerHeight,
    };
  });
const inside = (r: DOMRect, g: Geo) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.width <= g.vw + 0.5 && r.y + r.height <= g.vh + 0.5;
const over = (r: DOMRect, c: DOMRect) => r.x < c.right && r.right > c.x && r.y < c.bottom && r.bottom > c.y;

async function onBeat(page: Page, camera: "fly" | "overview") {
  await page.evaluate((c) => document.querySelector(`article.beat[data-camera="${c}"]`)!.scrollIntoView({ block: "start" }), camera);
}

test.describe("fly-by survey tag @real", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
    // A faster tour, so many named stops come round within the test's time.
    await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(2.5)));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  });

  test("tags every landmark in view, clear of each other, the copy and the header", async ({ page }) => {
    test.setTimeout(150_000);
    await onBeat(page, "fly");
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-flight", /.+/, { timeout: FIRST });
    let frames = 0, multi = 0, holds = 0, clash = 0, maxTags = 0, arrivedFrames = 0;
    const names = new Set<string>();
    const until = Date.now() + 70_000;
    while (Date.now() < until) {
      const g = await geo(page);
      frames++;
      maxTags = Math.max(maxTags, g.tags.length);
      if (g.tags.length >= 2) multi++;
      // The intro zoom is unlabelled: nothing until the camera reaches the first stop.
      if (g.arrived !== "1") expect(g.tags.map((x) => x.name), "no tags before the first arrival").toEqual([]);
      else arrivedFrames++;
      // No tags while the shot is the fireworks watch.
      if (g.shot.startsWith("fireworks")) expect(g.tags.map((x) => x.name), "no tags on the watch").toEqual([]);
      for (const x of g.tags) {
        expect(x.name).toMatch(NAMES);
        names.add(x.name);
        expect(inside(x.foot, g), `${x.key} foot in view`).toBe(true);
        expect(over(x.foot, g.copy), `${x.key} foot clear of the copy`).toBe(false);
        if (x.phase !== "post") {
          expect(inside(x.box, g), `${x.key} box in view`).toBe(true);
          expect(over(x.box, g.copy), `${x.key} box clear of the copy`).toBe(false);
          expect(over(x.box, g.header), `${x.key} box clear of the header`).toBe(false);
        }
        if (x.phase === "hold") holds++;
      }
      const boxes = g.tags.filter((x) => x.phase !== "post");
      if (boxes.some((a, i) => boxes.some((b, j) => i < j && over(a.box, b.box)))) clash++;
      await page.waitForTimeout(80);
    }
    // At tablet width the form leaves one strip clear, so only a lone tag fits.
    const roomy = (await page.evaluate(() => innerWidth)) !== 768;
    if (roomy) {
      expect(holds).toBeGreaterThan(10);
      expect(multi, "frames with 2+ tags").toBeGreaterThan(0);
    }
    expect(clash, "frames with overlapping tag boxes").toBe(0);
    expect(arrivedFrames, "frames after the first arrival").toBeGreaterThan(50);
    if (roomy) expect(names.size).toBeGreaterThan(3);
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
    // The tag hides on the next frame, which software GL (CI) can hold past the first read.
    await expect.poll(() => shown(page), { timeout: 2000, intervals: [50] }).toBe("");
    for (let i = 0; i < 40; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
  });

  test("the pilot's Building names switch is off by default and remembered", async ({ page }) => {
    test.setTimeout(120_000);
    await onBeat(page, "fly");
    await expect(page.locator("html")).toHaveAttribute("data-egg-here", "pilot", { timeout: FIRST });
    await expect(async () => {
      await page.keyboard.type("fly", { delay: 60 });
      await expect(page.locator("html")).toHaveAttribute("data-flying", "", { timeout: 1500 });
    }).toPass({ timeout: 30_000 });
    const names = page.locator("button.pilot-names");
    await expect(names).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(1000);
    expect((await geo(page)).tags, "off by default").toEqual([]);
    await names.click();
    await expect(names).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => sessionStorage.getItem("pilot-names"))).toBe("1");
    await names.click();
    await expect(names).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => sessionStorage.getItem("pilot-names"))).toBe("0");
  });

  // ?pilot starts at a fixed pose across Michigan Avenue; an egg takeover keeps wherever the tour was, which can hide every landmark.
  test("pilots can show every building's name, and hide them again", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?pilot");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await onBeat(page, "fly");
    await expect.poll(async () => (await geo(page)).t, { timeout: FIRST, intervals: [100] }).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    expect((await geo(page)).tags, "off by default").toEqual([]);
    await page.keyboard.press("n");
    expect(await page.evaluate(() => sessionStorage.getItem("pilot-names"))).toBe("1");
    await expect.poll(async () => (await geo(page)).tags.length, { timeout: 20_000, intervals: [100] }).toBeGreaterThan(0);
    let most = 0, clash = 0;
    for (let i = 0; i < 40; i++) {
      const g = await geo(page);
      most = Math.max(most, g.tags.length);
      for (const x of g.tags) {
        expect(x.name).toMatch(NAMES);
        expect(inside(x.foot, g), `${x.key} foot in view`).toBe(true);
      }
      const boxes = g.tags.filter((x) => x.phase !== "post");
      if (boxes.some((a, i) => boxes.some((b, j) => i < j && over(a.box, b.box)))) clash++;
      await page.waitForTimeout(100);
    }
    expect(clash, "overlapping name boxes").toBe(0);
    await page.keyboard.press("n");
    expect(await page.evaluate(() => sessionStorage.getItem("pilot-names"))).toBe("0");
    await expect.poll(async () => (await geo(page)).tags.length, { timeout: 3000, intervals: [100] }).toBe(0);
    expect(most).toBeGreaterThan(0);
  });
});
