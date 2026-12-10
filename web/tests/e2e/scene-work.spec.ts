import { expect, test, type Page } from "@playwright/test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { frameSnapshot, scrollThrough, waitForMotion } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/work/`, import.meta.url));
const ids = readdirSync(dir)
  .filter((f) => f.endsWith(".md"))
  .map((f) => f.replace(/\.md$/, ""));

// Scroll range that steps the visual: body top at 96 to body bottom at the viewport bottom.
async function range(page: Page) {
  return page.evaluate(() => {
    const b = document.querySelector(".body")!.getBoundingClientRect();
    return { start: b.top + scrollY - 96, end: b.bottom + scrollY - innerHeight };
  });
}

async function scrollAt(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(1500);
}

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");

for (const id of ids) {
  test.describe(id, () => {
    test("the visual pins beside the body from 1024", async ({ page }, info) => {
      test.skip(info.project.name !== "w1440");
      await page.goto(`/work/${id}`);
      const before = await page.locator(".visual").evaluate((el) => el.getBoundingClientRect().left);
      await waitForMotion(page, "desktop");
      const { start, end } = await range(page);
      const span = end - start;
      const top = async (y: number) => {
        await scrollAt(page, y);
        return page.locator(".visual").evaluate((el) => el.getBoundingClientRect().top);
      };
      const at = start + Math.min(600, span * 0.4);
      const t1 = await top(at);
      const t2 = await top(at + Math.min(400, span * 0.4));
      expect(Math.abs(t1 - t2)).toBeLessThanOrEqual(1);
      const left = await page.locator(".visual").evaluate((el) => el.getBoundingClientRect().left);
      expect(Math.abs(left - before)).toBeLessThanOrEqual(1);
    });

    test("no pin below 1024", async ({ page }, info) => {
      test.skip(info.project.name === "w1440");
      await page.goto(`/work/${id}`);
      await waitForMotion(page, modeOf(info.project.name));
      await expect(page.locator(".pin-spacer")).toHaveCount(0);
    });

    test("steps arrive in order and end on the still frame", async ({ page, browser }, info) => {
      await page.goto(`/work/${id}`);
      await waitForMotion(page, modeOf(info.project.name));
      // Below 1024 the visual sits above the fold and scrubs inline, so it starts partway through.
      if (info.project.name === "w1440") await expect(page.locator('.visual [data-step="2"]')).toHaveCSS("opacity", /^0(\.0\d*)?$/);
      await scrollThrough(page);
      const after = await frameSnapshot(page.locator(".visual svg"));

      const off = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
      const plain = await off.newPage();
      await plain.goto(new URL(`/work/${id}`, info.project.use.baseURL).toString());
      const still = await frameSnapshot(plain.locator(".visual svg"));
      await off.close();
      expect(after).toEqual(still);
    });

    test("strokes keep 2px at any width", async ({ page }) => {
      await page.goto(`/work/${id}`);
      const effect = await page.locator(".visual svg rect").first().evaluate((el) => getComputedStyle(el).vectorEffect);
      expect(effect).toBe("non-scaling-stroke");
    });

    test("each step's outline draws before it fills", async ({ page }, info) => {
      test.skip(info.project.name !== "w1440");
      await page.goto(`/work/${id}`);
      await waitForMotion(page, "desktop");
      // A step with no stroked shape has no outline; test the first later step that has one.
      const k = await page.evaluate(() => {
        const ks = [...document.querySelectorAll("[data-motion-only][data-draw]")].map((g) => +g.getAttribute("data-draw")!);
        return ks.find((n) => n >= 2) ?? 0;
      });
      test.skip(k === 0, "no stroked shapes after step 1");
      const total = await page.evaluate(
        () => new Set([...document.querySelectorAll(".visual [data-step]")].map((e) => e.getAttribute("data-step"))).size,
      );
      const { start, end } = await range(page);
      await scrollAt(page, start + ((k - 1 + 0.25) / total) * (end - start));
      const mid = await page.evaluate((n) => {
        const clones = [...document.querySelectorAll<SVGElement>(`[data-motion-only][data-draw="${n}"] > *`)];
        const group = document.querySelector(`.visual [data-step="${n}"]`)!;
        return {
          drawn: clones.some((c) => c.style.strokeDasharray !== ""),
          group: +getComputedStyle(group).opacity,
        };
      }, k);
      expect(mid.drawn).toBe(true);
      expect(mid.group).toBeLessThan(0.5);

      await scrollThrough(page);
      const opacities = await page.evaluate(() =>
        [...document.querySelectorAll("[data-motion-only][data-draw] > *")].map((c) => getComputedStyle(c).opacity),
      );
      expect(opacities.length).toBeGreaterThan(0);
      expect(new Set(opacities)).toEqual(new Set(["0"]));
    });
  });
}
