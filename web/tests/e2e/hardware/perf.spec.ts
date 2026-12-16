import { expect, test } from "../fixtures";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { perfLevel } from "../../../scripts/budget-lib.mjs";
import { layoutShift } from "../helpers/motion";
import { scrollThrough } from "./motion";

const workDir = fileURLToPath(new URL(`../../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`, import.meta.url));
const workRoutes = readdirSync(workDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => `/work/${f.replace(/\.md$/, "")}`);
const level = perfLevel(process.env.PERF_GATES);

// A real-time wheel through each page: CLS as a reader sees it, on real hardware.
for (const r of ["/", "/agents", ...workRoutes])
  test(`@both @hardware ${r} CLS while scrolling`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.goto(r);
    await scrollThrough(page);
    const cls = await layoutShift(page);
    await info.attach("cls", { body: String(cls), contentType: "text/plain" });
    console.log(`CLS ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });
