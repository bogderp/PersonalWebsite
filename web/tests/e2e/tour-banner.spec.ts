import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { stubStatus } from "./helpers/api";

// Fixed routes (seed picks the stop plan), each 500 frames of the page clock; a failure names its seed.
const SEEDS = [1, 2, 3, 4, 5, 6];
const FRAMES_PER_SEED = 500;
const FRAME_MS = 16;
// Mirrors the fly-by landmarks' labels in formations/chicago.ts.
const NAMES = /^(Buckingham Fountain|Millennium Park|Navy Pier|Willis Tower|John Hancock Center|Trump Tower|Field Museum|Shedd Aquarium|Adler Planetarium|Marina City|Wrigley Building|Tribune Tower|Lake Point Tower|Merchandise Mart|Art Institute|Soldier Field)$/;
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

// The tour runs on the page clock (runFor), so a slow runner sees the same frames as a fast one, only later.
async function boot(page: Page, url: string) {
  await stubStatus(page);
  // A faster tour, so many named stops come round in fewer frames.
  await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(2.5)));
  await installClock(page);
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
  await holdClock(page);
}

/** Types the pilot egg's word until the heli is hand-flown; the egg reads keys only once its beat is up. */
async function fly(page: Page) {
  await runUntil(page, async () => (await page.locator("html").getAttribute("data-egg-here")) === "pilot");
  await runUntil(page, async () => {
    await page.keyboard.type("fly");
    await page.clock.runFor(100);
    return (await page.locator("html").getAttribute("data-flying")) === "";
  });
}

test.describe("fly-by survey tag @real", () => {
  // Per-seed tests feed one tally; the last test checks the tour as a whole.
  test.describe.configure({ mode: "serial" });
  const tally = { frames: 0, multi: 0, holds: 0, clash: 0, arrivedFrames: 0, names: new Set<string>(), roomy: true };

  for (const seed of SEEDS)
    test(`tags every landmark in view, clear of each other, the copy and the header: seed ${seed}`, async ({ page }) => {
      await boot(page, `/?seed=${seed}`);
      await onBeat(page, "fly");
      await runUntil(page, async () => !!(await page.locator("canvas#particles").getAttribute("data-flight")));
      tally.roomy = (await page.evaluate(() => innerWidth)) !== 768;
      for (let f = 0; f < FRAMES_PER_SEED; f += 4) {
        const g = await geo(page);
        tally.frames++;
        if (g.tags.length >= 2) tally.multi++;
        // The intro zoom is unlabelled: nothing until the camera reaches the first stop.
        if (g.arrived !== "1") expect(g.tags.map((x) => x.name), `seed ${seed}: no tags before the first arrival`).toEqual([]);
        else tally.arrivedFrames++;
        // No tags while the shot is the fireworks watch.
        if (g.shot.startsWith("fireworks")) expect(g.tags.map((x) => x.name), "no tags on the watch").toEqual([]);
        for (const x of g.tags) {
          expect(x.name).toMatch(NAMES);
          tally.names.add(x.name);
          expect(inside(x.foot, g), `seed ${seed}: ${x.key} foot in view`).toBe(true);
          expect(over(x.foot, g.copy), `seed ${seed}: ${x.key} foot clear of the copy`).toBe(false);
          if (x.phase !== "post") {
            expect(inside(x.box, g), `seed ${seed}: ${x.key} box in view`).toBe(true);
            expect(over(x.box, g.copy), `seed ${seed}: ${x.key} box clear of the copy`).toBe(false);
            expect(over(x.box, g.header), `seed ${seed}: ${x.key} box clear of the header`).toBe(false);
          }
          if (x.phase === "hold") tally.holds++;
        }
        const boxes = g.tags.filter((x) => x.phase !== "post");
        expect(boxes.some((a, i) => boxes.some((b, j) => i < j && over(a.box, b.box))), `seed ${seed}: overlapping tag boxes`).toBe(false);
        await page.clock.runFor(4 * FRAME_MS);
      }
    });

  test("tags every landmark in view: across the seeds", () => {
    test.skip(tally.frames === 0, "the per-seed tests did not run in this worker");
    // At tablet width the form leaves one strip clear, so only a lone tag fits.
    if (tally.roomy) {
      expect(tally.holds).toBeGreaterThan(10);
      expect(tally.multi, "frames with 2+ tags").toBeGreaterThan(0);
      expect(tally.names.size).toBeGreaterThan(3);
    }
    expect(tally.arrivedFrames, "frames after the first arrival").toBeGreaterThan(50);
  });

  test("leaves with the beat and never shows on another one", async ({ page }) => {
    await boot(page, "/");
    await onBeat(page, "fly");
    await runUntil(page, async () => NAMES.test(await shown(page)));
    await onBeat(page, "overview");
    await page.clock.runFor(1_500);
    expect(await shown(page)).toBe("");
    for (let i = 0; i < 20; i++) {
      await page.clock.runFor(15 * FRAME_MS);
      expect(await shown(page)).toBe("");
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    for (let i = 0; i < 8; i++) {
      await page.clock.runFor(15 * FRAME_MS);
      expect(await shown(page)).toBe("");
    }
  });

  test("hides while the helicopter is hand-flown", async ({ page }) => {
    await boot(page, "/");
    await onBeat(page, "fly");
    await runUntil(page, async () => NAMES.test(await shown(page)));
    await fly(page);
    // Typed fly keeps touring (tags and all) until the first input.
    await page.keyboard.press("w");
    await page.clock.runFor(3_000);
    expect(await shown(page)).toBe("");
    for (let i = 0; i < 40; i++) {
      await page.clock.runFor(15 * FRAME_MS);
      expect(await shown(page)).toBe("");
    }
  });

  test("pilots can show every building's name, and hide them again", async ({ page }) => {
    // Seeds 1 and 2 start the heli where no landmark is in view at 375 px (a product edge, not a flake).
    await boot(page, "/?seed=3");
    await onBeat(page, "fly");
    await fly(page);
    await expect(page.locator("button.pilot-names")).toHaveCount(0);
    await page.keyboard.press("w");
    await page.clock.runFor(60 * FRAME_MS);
    expect((await geo(page)).tags, "off by default").toEqual([]);
    await page.keyboard.press("n");
    expect(await page.evaluate(() => sessionStorage.getItem("pilot-names"))).toBe("1");
    await runUntil(page, async () => (await geo(page)).tags.length > 0);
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
      await page.clock.runFor(6 * FRAME_MS);
    }
    expect(clash, "overlapping name boxes").toBe(0);
    await page.keyboard.press("n");
    await page.clock.runFor(3_000);
    expect((await geo(page)).tags).toHaveLength(0);
    expect(most).toBeGreaterThan(0);
  });
});
