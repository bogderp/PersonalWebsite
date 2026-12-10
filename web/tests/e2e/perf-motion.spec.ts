import { expect, test } from "@playwright/test";
import { perfLevel } from "../../scripts/budget-lib.mjs";
import { stubStatus } from "./helpers/api";
import { scrollThrough, waitForMotion } from "./helpers/motion";

// A long frame over 200 ms fails at PERF_GATES=error and only warns at warn.
for (const route of ["/", "/agents"])
  test(`@both frame metrics under 4x CPU throttle on ${route}`, async ({ page }, info) => {
    test.skip(info.project.name === "w768", "measured at w375 and w1440 only");
    await stubStatus(page);
    const mode = info.project.name === "w375" ? "mobile" : "desktop";
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const w = window as unknown as { __loaf: number[] };
      w.__loaf = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__loaf.push(e.duration);
      }).observe({ type: "long-animation-frame", buffered: true });
    });
    await page.goto(route);
    await waitForMotion(page, mode).catch(() => {});
    await page.evaluate(() => ((window as unknown as { __loaf: number[] }).__loaf.length = 0));
    await scrollThrough(page);
    const { loaf, renderer } = await page.evaluate(() => ({
      loaf: (window as unknown as { __loaf: number[] }).__loaf,
      renderer:
        document.querySelector("[data-scene=signal] canvas")?.getAttribute("data-renderer") ?? "none",
    }));
    const sorted = [...loaf].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]! : 0;
    const metrics = {
      route,
      project: info.project.name,
      frames: loaf.length,
      over50: loaf.filter((d) => d > 50).length,
      over200: loaf.filter((d) => d > 200).length,
      p95Ms: Math.round(p95),
      renderer,
    };
    await info.attach("frame-metrics", { body: JSON.stringify(metrics), contentType: "application/json" });
    console.log(JSON.stringify(metrics));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    if (metrics.over200 > 0) {
      const msg = `${metrics.over200} long frames over 200 ms on ${route} at ${metrics.project}`;
      if (perfLevel(process.env.PERF_GATES) === "error") expect(metrics.over200, msg).toBe(0);
      else console.warn(msg);
    }
  });
