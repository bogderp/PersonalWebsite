import { expect, test } from "./fixtures";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { perfLevel } from "../../scripts/budget-lib.mjs";
import { layoutShift } from "./helpers/motion";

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

// CLS while scrolling is a hardware test (hardware/perf.spec.ts); the LCP check lives in story.spec.ts.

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
    const cls = await layoutShift(page);
    console.log(`LATE ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });
