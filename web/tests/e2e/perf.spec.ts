import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { perfLevel } from "../../scripts/budget-lib.mjs";
import { layoutShift, scrollThrough } from "./helpers/motion";

const workDir = fileURLToPath(
  new URL(
    `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`,
    import.meta.url,
  ),
);
const workRoutes = readdirSync(workDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => `/work/${f.replace(/\.md$/, "")}`);
const level = perfLevel(process.env.PERF_GATES);

test("@both the LCP element is the prerendered name", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const tag = await page.evaluate(
    () =>
      new Promise<string>((res) => {
        let last: { element?: Element } | undefined;
        new PerformanceObserver((l) => {
          last = l.getEntries().at(-1) as unknown as typeof last;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => res(last?.element?.closest("h1") ? "h1" : (last?.element?.tagName ?? "none")), 300);
      }),
  );
  expect(tag).toBe("h1");
});

for (const r of ["/", "/agents", ...workRoutes])
  test(`@both ${r} CLS while scrolling`, async ({ page }, info) => {
    await page.goto(r);
    await scrollThrough(page);
    const cls = await layoutShift(page);
    await info.attach("cls", { body: String(cls), contentType: "text/plain" });
    console.log(`CLS ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });
