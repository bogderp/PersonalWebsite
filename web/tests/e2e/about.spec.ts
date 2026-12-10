import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { uniqueSlugs } from "../../src/lib/format";
import { ABOUT_SECTIONS } from "../../src/lib/about";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const read = (f: string) => parse(readFileSync(join(contentDir, set, f), "utf8"));
const site = read("site.yaml");
const experience = read("experience.yaml") as { company: string; start: string; kind?: string }[];
const archive = read("archive.yaml") as { title: string }[];
const projects = read("projects.yaml") as { title: string }[];
const featured = readdirSync(join(contentDir, set, "work"))
  .filter((f) => f.endsWith(".md"))
  .map((f) => readFileSync(join(contentDir, set, "work", f), "utf8"))
  .filter((t) => /^featured: true$/m.test(t))
  .map((t) => /^title: (.*)$/m.exec(t)![1]!.replace(/^["']|["']$/g, ""));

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

test("renders every ABOUT_SECTIONS id as a section, in order", async ({ page }) => {
  await page.goto("/about");
  const ids = await page.locator("main section[data-section]").evaluateAll((els) => els.map((e) => e.getAttribute("data-section")));
  expect(ids).toEqual([...ABOUT_SECTIONS]);
  for (const id of ABOUT_SECTIONS) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
});

test("has no career scene or canvas", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator('[data-scene="career"]')).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("has a group per company", async ({ page }) => {
  await page.goto("/about");
  const companies = [...new Set(experience.map((r) => r.company))];
  for (const company of companies) {
    await expect(page.getByRole("heading", { level: 3, name: company })).toHaveCount(1);
  }
  const chrono = experience.filter((r) => r.kind !== "student").sort((a, b) => a.start.localeCompare(b.start));
  const order = [...new Set(chrono.map((r) => r.company))];
  for (const slug of uniqueSlugs(order)) await expect(page.locator(`[id="${slug}"]`)).toHaveCount(1);
});

test("shows the origin line when the set has one", async ({ page }) => {
  await page.goto("/about");
  const summary = page.locator('section[data-section="summary"]');
  if (site.origin) await expect(summary).toContainText(plain(site.origin));
  else await expect(summary.locator(".origin")).toHaveCount(0);
});

test("lists pillars and featured work", async ({ page }) => {
  await page.goto("/about");
  const pillars = page.locator('section[data-section="pillars"]');
  for (const p of site.pillars) await expect(pillars).toContainText(p.title);
  const work = page.locator('section[data-section="work"]');
  for (const t of featured) await expect(work).toContainText(t);
  if (featured.length === 0) await expect(work.locator('a[href="#experience"]')).toHaveCount(1);
});

test("loads no JavaScript beyond the contact form's inline script", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "script") scripts.push(r.url());
  });
  await page.goto("/about");
  await page.waitForLoadState("networkidle");
  expect(scripts).toEqual([]);
  await expect(page.locator("script[src]")).toHaveCount(0);
  expect(await page.locator("script:not([src])").count()).toBeLessThanOrEqual(1);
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
