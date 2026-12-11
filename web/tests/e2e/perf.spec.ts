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
  const server = await (await page.request.get("/")).text();
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const lcp = await page.evaluate(
    (html) =>
      new Promise<{ tag: string; same: boolean }>((res) => {
        let last: { element?: Element } | undefined;
        new PerformanceObserver((l) => {
          last = l.getEntries().at(-1) as unknown as typeof last;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => {
          const h1 = last?.element?.closest("h1");
          const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
          const src = new DOMParser().parseFromString(html, "text/html").querySelector("h1");
          res({
            tag: h1 ? "h1" : (last?.element?.tagName ?? "none"),
            same: !!h1 && norm(h1.textContent) === norm(src?.textContent),
          });
        }, 300);
      }),
    server,
  );
  expect(lcp.tag).toBe("h1");
  expect(lcp.same).toBe(true);
});

for (const r of ["/", "/agents", ...workRoutes])
  test(`@both ${r} CLS while scrolling`, async ({ page }, info) => {
    // The pager takes the story one stop per wheel burst, so the long page needs more than the default.
    test.setTimeout(120_000);
    await page.goto(r);
    await scrollThrough(page);
    const cls = await layoutShift(page);
    await info.attach("cls", { body: String(cls), contentType: "text/plain" });
    console.log(`CLS ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });

// CI's Linux runner sometimes paints before Archivo decodes; holding the woff2 forces that
// swap on every run, so the fallback faces in global.css must keep it under the gate.
for (const r of ["/", "/agents", ...workRoutes])
  test(`@both ${r} CLS when Archivo arrives after first paint`, async ({ page }, info) => {
    await page.route("**/*.woff2", async (route) => {
      await new Promise((res) => setTimeout(res, 400));
      await route.continue();
    });
    await page.goto(r);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    const cls = await layoutShift(page);
    console.log(`LATE ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });
