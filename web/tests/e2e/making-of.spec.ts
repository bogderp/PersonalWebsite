import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { jsResources } from "./helpers/motion";

const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
const logFile = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
const storyFile = fileURLToPath(new URL(`${dir}/story.yaml`, import.meta.url));
const has = existsSync(logFile);
const log = (has ? parse(readFileSync(logFile, "utf8")) : {}) as {
  figures: { label: string; value: number; how: string }[];
  stages: { title: string }[];
  stories: { kind: string }[];
  features?: unknown[];
  eggs?: unknown[];
  links: { label: string; href: string }[];
};
const chicago = existsSync(storyFile) && /formation:\s*chicago\b/.test(readFileSync(storyFile, "utf8"));

test.skip(!has, "this content set has no build-log.yaml");

test("renders intro, figures, pipeline, stories and links in order @both", async ({ page }) => {
  await page.goto("/making-of");
  await expect(page).toHaveTitle(/^How this site was built/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How this site was built");
  const heads = await page.locator("main h2").allTextContents();
  expect(heads).toEqual([
    "By the numbers",
    "The pipeline",
    "Pivots and caught bugs",
    ...(log.features?.length ? ["What is inside the scene"] : []),
    ...(log.eggs?.length ? ["Hidden things"] : []),
    "What I did",
    "Further reading",
  ]);
  const tiles = page.locator("[data-figure]");
  await expect(tiles).toHaveCount(log.figures.length);
  for (const [i, f] of log.figures.entries()) {
    await expect(tiles.nth(i)).toContainText(String(f.value));
    await expect(tiles.nth(i)).toContainText(f.label);
  }
  const tops = await page.evaluate(() =>
    ["[data-intro]", "[data-figures]", "[data-stage-list]", "[data-stories]", "#human-section", "[data-links]"].map(
      (s) => document.querySelector(s)?.getBoundingClientRect().top ?? NaN,
    ),
  );
  expect(tops.every((y) => !Number.isNaN(y))).toBe(true);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  for (const l of log.links) await expect(page.locator("[data-links]").getByRole("link", { name: l.label })).toHaveAttribute("href", l.href);
});

test("lists how every figure is counted @both", async ({ page }) => {
  await page.goto("/making-of");
  await expect(page.getByRole("heading", { name: "How these are counted" })).toBeVisible();
  const items = page.locator("[data-how] li");
  await expect(items).toHaveCount(log.figures.length);
  for (const [i, f] of log.figures.entries()) await expect(items.nth(i)).toContainText(f.how);
});

test("the diagram is a hidden SVG with one node per stage and a list with the same stages @both", async ({ page }) => {
  await page.goto("/making-of");
  const svg = page.locator("main svg[aria-hidden='true']:visible");
  await expect(svg).toHaveCount(1);
  await expect(svg.locator("[data-stage]")).toHaveCount(log.stages.length);
  await expect(page.locator("[data-stage-list] li h3")).toHaveText(log.stages.map((s) => s.title));
});

test("draws one retired branch per pivot story @both", async ({ page }) => {
  await page.goto("/making-of");
  const pivots = log.stories.filter((s) => s.kind === "pivot").length;
  await expect(page.locator("svg:visible [data-retired]")).toHaveCount(pivots);
  await expect(page.locator("svg:visible [data-retired] text")).toHaveText(Array(pivots).fill("retired"));
});

test("loads no canvas, and no JavaScript beyond the egg-reveal script @both", async ({ page }) => {
  await page.goto("/making-of");
  await page.waitForLoadState("networkidle");
  const js = await jsResources(page);
  // The reveal script plus at most the shared eggs-store chunk; never the engine.
  if (log.eggs?.length) expect(js.some((p) => p.includes("Eggs"))).toBe(true);
  expect(js.length).toBeLessThanOrEqual(log.eggs?.length ? 2 : 0);
  for (const p of js) expect(p).not.toMatch(/particles|engine|chicago|director|konami|cheats/i);
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("fits phones: no horizontal overflow at 320, 375 and 1440, two tile columns at 375, links at least 44 by 44 @both", async ({ page }) => {
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/making-of");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const box of await page.locator("main a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/making-of");
  const cols = await page.locator("[data-figures]").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(2);
});

test("diagram motion is off with reduced motion @both", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/making-of");
  expect(await page.locator("svg:visible .dash").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await page.locator("svg:visible .dash").evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
});

test("credits OpenStreetMap exactly when the story uses the Chicago formation @both", async ({ page }) => {
  await page.goto("/making-of");
  const credit = page.locator("main [data-osm-credit]");
  if (!chicago) return expect(credit).toHaveCount(0);
  await expect(credit).toHaveText("Map data © OpenStreetMap contributors");
  await expect(credit.getByRole("link")).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
});

test("axe is clean @both", async ({ page }) => {
  await page.goto("/making-of");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
