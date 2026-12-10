import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { perfLevel } from "../../scripts/budget-lib.mjs";
import { layoutShift, scrollThrough, waitForMotion } from "./helpers/motion";

const workDir = fileURLToPath(
  new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`, import.meta.url),
);
const workRoutes = readdirSync(workDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => `/work/${f.replace(/\.md$/, "")}`);
const level = perfLevel(process.env.PERF_GATES);

test("@both the hero name is the LCP element", async ({ page }) => {
  await page.goto("/");
  const tag = await page.evaluate(
    () =>
      new Promise<string>((res) =>
        new PerformanceObserver((l) => {
          const e = l.getEntries().at(-1) as unknown as { element?: Element };
          res(e.element?.closest("h1") ? "h1" : (e.element?.tagName ?? "none"));
        }).observe({ type: "largest-contentful-paint", buffered: true }),
      ),
  );
  expect(tag).toBe("h1");
});

for (const r of ["/", "/agents", ...workRoutes])
  test(`@both ${r} CLS with motion while scrolling`, async ({ page }, info) => {
    await page.goto(r);
    await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
    await scrollThrough(page);
    const cls = await layoutShift(page);
    await info.attach("cls", { body: String(cls), contentType: "text/plain" });
    console.log(`CLS ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });

test("@both first paint shows the still frames before GSAP arrives", async ({ page }) => {
  // Entry scripts are the module scripts in the HTML; every other chunk waits 3 s.
  const html = await (await page.request.get("/")).text();
  const entries = new Set([...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]));
  await page.route("**/*.js", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!entries.has(path)) await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const scenes = page.locator("[data-scene]");
  expect(await scenes.count()).toBeGreaterThan(0);
  for (const s of await scenes.all()) {
    await expect(s).toBeVisible();
    await expect(s).toHaveAttribute("data-frame", "final");
  }
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
});
