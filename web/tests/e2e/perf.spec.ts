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

// The h1 is hidden from the first frame while the dots write the name (4f6f278), so the LCP is
// the first beat's copy; it must still be text the server rendered.
test("@both the LCP element is prerendered text in the first beat", async ({ page }) => {
  const server = await (await page.request.get("/")).text();
  await page.goto("/", { waitUntil: "load" });
  await expect(page.locator("html")).toHaveAttribute("data-gl", /on|off/, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const lcp = await page.evaluate(
    (html) =>
      new Promise<{ first: boolean; text: string; prerendered: boolean }>((res) => {
        let last: { element?: Element } | undefined;
        new PerformanceObserver((l) => {
          // A candidate the page later removes reports no element.
          last = (l.getEntries() as unknown as NonNullable<typeof last>[]).findLast((e) => e.element) ?? last;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => {
          const el = last?.element;
          const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
          const text = norm(el?.textContent);
          const src = norm(new DOMParser().parseFromString(html, "text/html").body.textContent);
          res({
            first: el?.closest("article.beat") === document.querySelector("article.beat"),
            text,
            prerendered: text.length > 0 && src.includes(text),
          });
        }, 300);
      }),
    server,
  );
  expect(lcp.first).toBe(true);
  expect(lcp.prerendered).toBe(true);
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
