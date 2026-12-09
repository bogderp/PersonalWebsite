import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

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

test("title, intro and the full graph", async ({ page }) => {
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(agents.title);
  await expect(page.getByText(flat(agents.intro))).toBeVisible();
  await expect(page.locator('[data-scene="agents"] figcaption')).toHaveText(flat(agents.guardrail));
});

test("six numbered stages in order with their bodies", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator('[data-scene="agents"] ol > li');
  await expect(items).toHaveCount(6);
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

test("stage list stays inside the content column at 768", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/agents");
  const { list, column } = await page.evaluate(() => {
    const ol = document.querySelector('[data-scene="agents"] ol')!.getBoundingClientRect();
    const gutter = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gutter"));
    return { list: ol.right, column: document.body.clientWidth - gutter };
  });
  expect(list).toBeLessThanOrEqual(column + 0.5);
});
