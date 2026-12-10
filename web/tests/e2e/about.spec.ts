import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { uniqueSlugs } from "../../src/lib/format";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const read = (f: string) => parse(readFileSync(join(contentDir, set, f), "utf8"));
const site = read("site.yaml");
const experience = read("experience.yaml") as { company: string; start: string; kind?: string }[];
const archive = read("archive.yaml") as { title: string }[];
const projects = read("projects.yaml") as { title: string }[];

const plain = (s: string) =>
  s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();

test("about shows the heading and every paragraph of about_long", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About");
  const body = plain(await page.locator("main").innerText());
  for (const p of (site.about_long as string).split(/\n\s*\n/)) {
    expect(body).toContain(plain(p));
  }
});

test("about has the career scene and a group per company", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator('[data-scene="career"]')).toBeAttached();
  const companies = [...new Set(experience.map((r) => r.company))];
  for (const company of companies) {
    await expect(page.getByRole("heading", { level: 3, name: company })).toHaveCount(1);
  }
  const chrono = experience.filter((r) => r.kind !== "student").sort((a, b) => a.start.localeCompare(b.start));
  const order = [...new Set(chrono.map((r) => r.company))];
  for (const slug of uniqueSlugs(order)) await expect(page.locator(`[id="${slug}"]`)).toHaveCount(1);
});

test("every career band link resolves to an element id", async ({ page }) => {
  await page.goto("/about");
  const ids = await page
    .locator('[data-scene="career"] a[href^="/about#"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("#")[1]));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
});

test("about lists archive, projects, education, skills and activities", async ({ page }) => {
  await page.goto("/about");
  const main = page.locator("main");
  for (const t of [...archive, ...projects]) await expect(main).toContainText(t.title);
  for (const e of site.education) await expect(main).toContainText(e.school);
  for (const s of site.skills) await expect(main).toContainText(s.group);
  for (const a of site.activities) await expect(main).toContainText(a.title);
});

test("portrait has alt text, is optimized and stays small", async ({ page }) => {
  await page.goto("/about");
  const img = page.locator("main img").first();
  await expect(img).toHaveAttribute("alt", /\S/);
  expect(await img.getAttribute("src")).toContain("/_astro/");
  expect((await img.boundingBox())!.width).toBeLessThanOrEqual(80);
});

test("no horizontal overflow", async ({ page }) => {
  await page.goto("/about");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`about passes axe in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/about");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}
