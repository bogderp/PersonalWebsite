import type { Page } from "@playwright/test";

export async function jsResources(page: Page): Promise<string[]> {
  // __perf: the real performance when the page clock is installed (fixtures installClock).
  return page.evaluate(() =>
    ((window as unknown as { __perf?: Performance }).__perf ?? performance)
      .getEntriesByType("resource")
      .map((e) => new URL(e.name).pathname)
      .filter((p) => p.endsWith(".js"))
      .sort(),
  );
}

/** Layout shift so far; two frames let the buffered entries reach the observer, at any frame rate. */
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
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            add(po.takeRecords());
            po.disconnect();
            resolve(sum);
          }),
        );
      }),
  );
}
