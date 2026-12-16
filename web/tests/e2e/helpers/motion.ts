import type { Page } from "@playwright/test";

export async function jsResources(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((e) => new URL(e.name).pathname)
      .filter((p) => p.endsWith(".js"))
      .sort(),
  );
}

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

export async function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        const add = (list: PerformanceEntryList) => {
          for (const e of list as unknown as { value: number; hadRecentInput: boolean }[])
            if (!e.hadRecentInput) sum += e.value;
        };
        const po = new PerformanceObserver((l) => add(l.getEntries()));
        po.observe({ type: "layout-shift", buffered: true });
        setTimeout(() => {
          add(po.takeRecords());
          po.disconnect();
          resolve(sum);
        }, 100);
      }),
  );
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
