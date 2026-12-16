import type { Page } from "@playwright/test";

/** Wheels through the whole page in real time, as a reader would; for CLS and smoothness on real hardware. */
export async function scrollThrough(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  for (let i = 0; i < 600; i++) {
    const atEnd = await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
    if (atEnd) break;
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(1000);
}

/**
 * making-of's morph state after holding still for `ms` and at least 12 frames past its 1.25 s dwell + morph
 * clock: the springs step at most 1/20 s a frame (0.5 s settle = 10 frames), so they trail the wall below 20 fps.
 */
export async function morphAfter(page: Page, ms: number): Promise<string | undefined> {
  return page.evaluate(
    (ms) =>
      new Promise<string | undefined>((resolve) => {
        const start = performance.now();
        let late = 0;
        const tick = (now: number) => {
          if (now - start > 1_250) late++;
          if (now - start >= ms && late >= 12) return resolve(document.documentElement.dataset.mkMorph);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}
