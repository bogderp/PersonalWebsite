import { test as base, type BrowserContext, type Page } from "@playwright/test";

export * from "@playwright/test";

// E2E_CPU_THROTTLE=6 slows every page's main thread 6x over CDP: the proof that no outcome depends on machine speed.
const rate = Number(process.env.E2E_CPU_THROTTLE ?? 0);

async function throttle(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
}

/**
 * Timeout for a wait on a readiness signal (engine boot, a worker build, the network): none of its own, so a slow
 * machine waits longer instead of failing; the config's test timeout still catches a hang. Guarded by e2e-guard.test.ts.
 */
export const READY = 0;

/**
 * page.clock.install(), keeping the real `performance` as `window.__perf`: the fake one has no resource or
 * navigation entries, so specs that read them (jsResources) would pass on an empty list.
 */
export async function installClock(page: Page): Promise<void> {
  await page.addInitScript(() => ((window as unknown as { __perf: Performance }).__perf = performance));
  await page.clock.install();
}

/**
 * Stops the page's clock where it is: rAF, timers and performance.now then move only on `page.clock.runFor`.
 * Needs `installClock(page)` before `goto`. Engine workers keep real time; they draw what the page sends.
 */
export async function holdClock(page: Page): Promise<void> {
  // The clock still flows until paused, so a slow page can pass the target first; aim further ahead then.
  for (let ahead = 50; ; ahead *= 4) {
    try {
      return await page.clock.pauseAt((await page.evaluate(() => Date.now())) + ahead);
    } catch (e) {
      if (!String(e).includes("to the past")) throw e;
    }
  }
}

/**
 * Runs the held clock in `stepMs` slices until `ready` holds, for waits on real async work (builds, workers) that
 * the page only applies on its next frame. Bounded by the test timeout, not by a guess at the machine's speed.
 */
export async function runUntil(page: Page, ready: () => Promise<boolean>, stepMs = 100): Promise<void> {
  while (!(await ready())) await page.clock.runFor(stepMs);
}

export const test = base.extend({
  context: async ({ context, browserName }, use) => {
    if (rate > 1 && browserName === "chromium") context.on("page", (p) => void throttle(context, p).catch(() => {}));
    await use(context);
  },
  page: async ({ page, context, browserName }, use) => {
    if (rate > 1 && browserName === "chromium") await throttle(context, page);
    await use(page);
  },
});
