import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { jsResources } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const file = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/agents.yaml`, import.meta.url));
const agents = parse(readFileSync(file, "utf8")) as {
  title: string;
  intro: string;
  guardrail: string;
  stages: { title: string; body: string }[];
  practices: { title: string; body: string }[];
  result?: string;
};
const flat = (s: string) => s.trim().replace(/\s+/g, " ");

const askFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask.yaml`, import.meta.url));
const ask = (parse(readFileSync(askFile, "utf8")) ?? []) as { question: string; answer: string }[];

test("keeps the intro, guardrail, stages and ask Q&A in order", async ({ page }) => {
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(agents.title);
  await expect(page.getByText(flat(agents.intro))).toBeVisible();
  const ys = await page.evaluate(() => {
    const top = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? NaN;
    return [top("[data-intro]"), top("[data-guardrail]"), top("[data-stages]"), top("#ask-section")];
  });
  expect(ys.every((y) => !Number.isNaN(y)) || ask.length === 0).toBe(true);
  const known = ys.filter((y) => !Number.isNaN(y));
  expect(known).toEqual([...known].sort((a, b) => a - b));
  await expect(page.locator("[data-guardrail]")).toHaveText(flat(agents.guardrail));
});

test("graph is a static SVG in the accent colours", async ({ page }) => {
  await page.goto("/agents");
  const graph = page.locator("[data-agent-graph]");
  await expect(graph).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator("[data-animate]")).toHaveCount(0);
  const strokes = await graph.locator("[stroke], path, circle").evaluateAll((els) =>
    els.map((e) => (e.getAttribute("stroke") ?? "") + getComputedStyle(e).stroke),
  );
  expect(strokes.some((v) => v.includes("var(--c1)") || v.includes("var(--c2)") || /rgb/.test(v))).toBe(true);
  const src = await graph.evaluate((el) => el.outerHTML);
  expect(src).toMatch(/var\(--c1\)/);
  expect(src).toMatch(/var\(--c2\)/);
});

test("lists every stage title and body", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator("[data-stages] > li");
  await expect(items).toHaveCount(agents.stages.length);
  for (const [i, s] of agents.stages.entries()) {
    await expect(items.nth(i)).toContainText(s.title);
    await expect(items.nth(i)).toContainText(flat(s.body));
  }
});

test("every practice is listed", async ({ page }) => {
  await page.goto("/agents");
  const dts = page.locator("main dl dt");
  await expect(dts).toHaveCount(agents.practices.length);
  for (const [i, p] of agents.practices.entries()) {
    await expect(dts.nth(i)).toHaveText(p.title);
    await expect(page.locator("main dl dd").nth(i)).toHaveText(flat(p.body));
  }
});

test("shows the suggested questions when the set has any", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator("#ask-section details");
  await expect(items).toHaveCount(ask.length);
  for (const [i, q] of ask.entries()) {
    await expect(items.nth(i).locator("summary")).toHaveText(q.question);
    await expect(items.nth(i)).toContainText(flat(q.answer));
  }
});

// Base still ships the legacy scene boot until Task 6 removes it; the page itself adds none.
test("loads no JavaScript", async ({ page }) => {
  await page.goto("/agents");
  await page.waitForLoadState("networkidle");
  const js = (await jsResources(page)).filter((p) => !/Base\.astro_astro_type_script/.test(p));
  expect(js).toEqual([]);
  expect(await page.locator("main script").count()).toBe(0);
});

test("result shows only when the content has one", async ({ page }) => {
  await page.goto("/agents");
  const result = page.locator("[data-result]");
  if (agents.result) {
    await expect(result).toHaveText(flat(agents.result));
  } else {
    await expect(result).toHaveCount(0);
  }
});

test("title tag names the site", async ({ page }) => {
  await page.goto("/agents");
  await expect(page).toHaveTitle(new RegExp(`^${agents.title}, `));
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/agents");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("no horizontal overflow", async ({ page }) => {
  await page.goto("/agents");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("question summaries are 44px tall targets", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/agents");
  for (const box of await page.locator("#ask-section summary").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
    expect(box).toBeGreaterThanOrEqual(44);
  }
});

test("graph fits and stays readable at 375", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/agents");
  const box = await page.locator("[data-agent-graph]").boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(240);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
});
