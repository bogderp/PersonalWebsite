import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";
import { instrumentFrames, readFrames, resetFrames } from "./helpers/frames";

const FIRST = 60_000;

async function start(page: Page) {
  await stubStatus(page);
  await instrumentFrames(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  // Let first builds and uploads settle so the counters see scroll, not boot.
  await page.waitForTimeout(2500);
}

async function wheel(page: Page, total: number, step = 120) {
  for (let d = 0; d < total; d += step) {
    await page.mouse.wheel(0, Math.min(step, total - d));
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(800);
}

test.describe("scroll frame cost @both", () => {
  test("no layout reads inside the frame loop while scrolling", async ({ page }) => {
    await start(page);
    await resetFrames(page);
    const vh = page.viewportSize()!.height;
    await wheel(page, vh * 3);
    const f = await readFrames(page);
    expect(f.frames).toBeGreaterThan(20);
    expect(f.layoutReads).toBe(0);
  });

  test("uploads happen only when a formation loads", async ({ page }) => {
    await start(page);
    await resetFrames(page);
    await wheel(page, page.viewportSize()!.height * 3);
    const f = await readFrames(page);
    expect(f.uploads).toBe(f.loads * 2);
    expect(f.loads).toBeLessThanOrEqual(f.frames);
  });

  test("steady scroll inside a beat writes no DOM", async ({ page }) => {
    await start(page);
    // Park a quarter of the way into the second beat: past the previous morph, before the next.
    await page.evaluate(() => {
      const beats = [...document.querySelectorAll<HTMLElement>("article.beat")];
      const a = beats[1]!.getBoundingClientRect().top + scrollY;
      const b = beats[2]!.getBoundingClientRect().top + scrollY;
      scrollTo(0, a + (b - a - innerHeight * 0.95) * 0.3);
    });
    await page.waitForTimeout(1500);
    const y0 = await page.evaluate(() => scrollY);
    await resetFrames(page);
    // scrollTo, not wheel: the pager turns any wheel into a whole-beat jump that legitimately rewrites aria-current.
    for (let i = 1; i <= 6; i++) {
      await page.evaluate((y) => scrollTo(0, y), y0 + i * 10);
      await page.waitForTimeout(32);
    }
    await page.waitForTimeout(800);
    const f = await readFrames(page);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(y0);
    expect(f.mutations).toBe(0);
  });

  test("nothing integrates a hidden-tab gap", async ({ page }) => {
    await start(page);
    const level = await page.locator("canvas#particles").getAttribute("data-level");
    await resetFrames(page);
    // Headless ignores a CDP freeze for rAF, so a 5 s stall stands in: the next frame sees the same gap.
    await page.evaluate(() => {
      const end = performance.now() + 5000;
      while (performance.now() < end);
    });
    await page.waitForTimeout(600);
    const f = await readFrames(page);
    expect(f.maxGapMs, "the freeze must have produced a real gap").toBeGreaterThan(1000);
    expect(f.maxSimDt).toBeLessThanOrEqual(1 / 20 + 1e-6);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-level", level!);
  });

  test("the worker engine never integrates a gap it fell behind on", async ({ page }) => {
    await start(page);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-engine", "worker");
    await resetFrames(page);
    type Probe = { maxDt: number; maxSimDt: number; send(m: { stallMs: number }): void };
    await page.evaluate(() => (window as unknown as { __particlesProbe: Probe }).__particlesProbe.send({ stallMs: 1500 }));
    await page.waitForTimeout(2200);
    const w = await page.evaluate(() => ({ ...(window as unknown as { __particlesProbe: Probe }).__particlesProbe }));
    expect(w.maxDt, "frames posted during the stall must fold into one").toBeGreaterThan(0.5);
    expect(w.maxSimDt).toBeGreaterThan(0);
    expect(w.maxSimDt).toBeLessThanOrEqual(1 / 20 + 1e-6);
  });

  test("report frame cost", async ({ page }, info) => {
    await start(page);
    await page.waitForTimeout(3000);
    await resetFrames(page);
    await wheel(page, page.viewportSize()!.height * 3);
    const f = await readFrames(page);
    const renderer = await page.locator("canvas#particles").getAttribute("data-renderer");
    const line = `${info.project.name} ${renderer}: ${JSON.stringify(f)}`;
    console.log(line);
    await info.attach("frame-cost", { body: line, contentType: "text/plain" });
    expect(f.frames).toBeGreaterThan(20);
    // Software GL (CI) renders in the CPU, so its numbers are recorded, not asserted.
    test.skip(renderer !== "hardware", `software renderer: ${line}`);
    expect(f.loafMax).toBeLessThanOrEqual(200);
    expect(f.tickMsMedian).toBeLessThanOrEqual(4);
  });
});
