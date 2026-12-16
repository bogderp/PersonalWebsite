import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { afterFrames, stubStatus } from "./helpers/api";
import { instrumentFrames, readFrames, resetFrames } from "./helpers/frames";
import { FORMATIONS } from "../../src/particles/ids";

// Frame-loop contracts on the page clock: every frame below is a page-clock frame, so the counts hold at any speed.
// Frame cost in milliseconds is a hardware test (hardware/perf-scroll.spec.ts).
async function start(page: Page) {
  await stubStatus(page);
  // Before the probe, so the probe wraps the page clock's rAF and counts the frames the director runs.
  await installClock(page);
  await instrumentFrames(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
  await holdClock(page);
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  // First builds and uploads land before the counters start, so they see scroll, not boot.
  await page.clock.runFor(2_500);
  // Late real async work (fonts, builds that regroup the page) re-lays out once when it lands; wait for a quiet page.
  await page.evaluate(() => document.fonts.ready);
  await runUntil(page, async () => {
    await resetFrames(page);
    await page.clock.runFor(500);
    const f = await readFrames(page);
    return f.layoutReads === 0 && f.mutations === 0;
  });
}

const chunk = new RegExp(
  `/_astro/(${Object.keys(FORMATIONS).filter((id) => id !== "name" && id !== "placeholder").join("|")})\\.[\\w-]+\\.js$`,
);

/** Formation chunks the page asked for; while `held`, new ones wait for `release`, so no def lands mid-measure. */
async function formationGate(page: Page) {
  const asked = new Set<string>();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const g = { asked, held: false, release };
  await page.route(chunk, async (route) => {
    asked.add(route.request().url());
    if (g.held) await gate;
    await route.continue();
  });
  return g;
}

/** Returns once every chunk asked for so far has run, so the director already knows those defs. */
const landAsked = (page: Page, asked: Set<string>) =>
  page.evaluate((us) => Promise.all(us.map((u) => import(u))).then(() => 0), [...asked]);

async function wheel(page: Page, total: number, step = 120) {
  for (let d = 0; d < total; d += step) {
    await page.mouse.wheel(0, Math.min(step, total - d));
    await page.clock.runFor(16);
  }
  await page.clock.runFor(800);
}

test.describe("scroll frame cost @both", () => {
  test("no layout reads inside the frame loop while scrolling", async ({ page }) => {
    await start(page);
    await resetFrames(page);
    const vh = page.viewportSize()!.height;
    await wheel(page, vh * 3);
    const f = await readFrames(page);
    expect(f.frames).toBeGreaterThan(20);
    expect(f.layoutReads, f.readSites.join("\n")).toBe(0);
  });

  test("a formation that lands mid-scroll is placed without reading layout", async ({ page }) => {
    // Hold every formation chunk but the name's, so their defs land during the wheel on any machine.
    const g = await formationGate(page);
    g.held = true;
    await start(page);
    expect(g.asked.size, "the page asked for a formation before scrolling").toBeGreaterThan(0);
    await resetFrames(page);
    const vh = page.viewportSize()!.height;
    await wheel(page, vh);
    g.release();
    await landAsked(page, g.asked);
    await wheel(page, vh);
    const f = await readFrames(page);
    expect(f.layoutReads, f.readSites.join("\n")).toBe(0);
  });

  // Real clock: a build reply lands between page frames as it would for a visitor; a held clock bunches them.
  test("uploads happen only when a formation loads", async ({ page }) => {
    await stubStatus(page);
    await instrumentFrames(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
    const size = page.viewportSize()!;
    await page.mouse.move(size.width / 2, size.height / 2);
    await afterFrames(page, 150);
    await resetFrames(page);
    for (let d = 0; d < size.height * 3; d += 120) {
      await page.mouse.wheel(0, 120);
      await afterFrames(page, 1);
    }
    await afterFrames(page, 50);
    const f = await readFrames(page);
    expect(f.uploads).toBe(f.loads * 2);
    expect(f.loads).toBeLessThanOrEqual(f.frames);
  });

  test("steady scroll inside a beat writes no DOM", async ({ page }) => {
    // A def landing marks its beat draggable once; that is a state change, not a frame's write.
    const g = await formationGate(page);
    await start(page);
    // Park a quarter of the way into the second beat: past the previous morph, before the next.
    await page.evaluate(() => {
      const beats = [...document.querySelectorAll<HTMLElement>("article.beat")];
      const a = beats[1]!.getBoundingClientRect().top + scrollY;
      const b = beats[2]!.getBoundingClientRect().top + scrollY;
      scrollTo(0, a + (b - a - innerHeight * 0.95) * 0.3);
    });
    await page.clock.runFor(1_500);
    // The ask beat's status line clears data-pending when its fetch lands, real async the frames must not count.
    await runUntil(page, async () => (await page.locator("main [data-pending]").count()) === 0);
    await landAsked(page, g.asked);
    await page.clock.runFor(100);
    g.held = true;
    const y0 = await page.evaluate(() => scrollY);
    await resetFrames(page);
    // scrollTo, not wheel: the pager turns any wheel into a whole-beat jump that legitimately rewrites aria-current.
    for (let i = 1; i <= 6; i++) {
      await page.evaluate((y) => scrollTo(0, y), y0 + i * 10);
      await page.clock.runFor(32);
    }
    await page.clock.runFor(800);
    const f = await readFrames(page);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(y0);
    expect(f.frames).toBeGreaterThan(20);
    expect(f.mutations, f.writes.join("\n")).toBe(0);
    g.release();
  });

  test("nothing integrates a hidden-tab gap", async ({ page }) => {
    await start(page);
    const level = await page.locator("canvas#particles").getAttribute("data-level");
    await resetFrames(page);
    // A 5 s jump of the page clock with no frame in between: the next frame sees the whole gap, as after a hidden tab.
    await page.clock.fastForward(5_000);
    await page.clock.runFor(600);
    const f = await readFrames(page);
    expect(f.maxGapMs, "the jump must have produced a real gap").toBeGreaterThan(1000);
    expect(f.maxSimDt).toBeLessThanOrEqual(1 / 20 + 1e-6);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-level", level!);
  });

  test("the worker engine never integrates a gap it fell behind on", async ({ page }) => {
    await start(page);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-engine", "worker");
    await resetFrames(page);
    type Probe = { maxDt: number; maxSimDt: number; send(m: { stallMs: number }): void };
    const probe = () => page.evaluate(() => ({ ...(window as unknown as { __particlesProbe: Probe }).__particlesProbe }));
    // The worker busy-waits 1.5 s of real time while the page posts frames; the first few queue up behind it.
    await page.evaluate(() => (window as unknown as { __particlesProbe: Probe }).__particlesProbe.send({ stallMs: 1500 }));
    await page.clock.runFor(1_000);
    await expect.poll(async () => (await probe()).maxDt, { message: "frames posted during the stall fold into one", timeout: READY }).toBeGreaterThan(1 / 20);
    const w = await probe();
    expect(w.maxSimDt).toBeGreaterThan(0);
    expect(w.maxSimDt).toBeLessThanOrEqual(1 / 20 + 1e-6);
  });
});
