import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(
  new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url),
);
const yaml = <T>(file: string) => parse(readFileSync(dir + file, "utf8")) as T;

type Titled = { title: string; body: string };
const site = yaml<{
  nameplate: { model: string };
  tagline: string;
  about_long: string;
  pillars: Titled[];
}>("site.yaml");
const agents = yaml<{ stages: Titled[] }>("agents.yaml");

const works = readdirSync(dir + "work")
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const front = readFileSync(dir + "work/" + f, "utf8").split(/^---\s*$/m)[1] ?? "";
    const data = parse(front) as { title: string; summary: string; featured: boolean };
    return { id: f.replace(/\.md$/, ""), ...data };
  });

const routes = ["/", "/about", "/agents", ...works.map((w) => `/work/${w.id}`), "/no-such-page"];

function copyFor(route: string): string[] {
  if (route === "/")
    return [
      site.tagline,
      ...site.pillars.flatMap((p) => [p.title, p.body]),
      ...works.filter((w) => w.featured).map((w) => w.title),
      ...agents.stages.map((s) => s.title),
    ];
  if (route === "/about")
    return site.about_long
      .split(/\n\s*\n/)
      .map((p) => p.trim().slice(0, 40))
      .filter(Boolean);
  if (route === "/agents") return agents.stages.map((s) => s.body);
  const work = works.find((w) => route === `/work/${w.id}`);
  return work ? [work.summary] : [];
}

test.describe("every route @both", () => {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    for (const r of routes)
      test(`${r} shows its still frames and copy`, async ({ page }) => {
        await page.goto(r);
        for (const f of await page.locator("[data-scene]").all()) {
          await expect(f).toBeVisible();
          await expect(f).toHaveAttribute("data-frame", "final");
        }
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("footer [data-nameplate]")).toContainText(site.nameplate.model);
        for (const text of copyFor(r))
          await expect(page.getByText(flat(text), { exact: false }).first()).toBeVisible();
      });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    for (const r of routes)
      test(`${r} runs no animation`, async ({ page }) => {
        await page.goto(r);
        expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      });
  });

  const scriptSrcs = (page: import("@playwright/test").Page) =>
    page.evaluate(() => [...document.scripts].map((s) => s.src).sort());

  for (const r of [...routes, "/print/resume"])
    test(`${r} loads the same entry scripts as the home page`, async ({ page }) => {
      await page.goto("/");
      const home = await scriptSrcs(page);
      expect(home.length).toBeLessThanOrEqual(2);
      await page.goto(r);
      expect(await scriptSrcs(page)).toEqual(r === "/print/resume" ? [] : home);
    });

  for (const r of routes)
    for (const colorScheme of ["light", "dark"] as const)
      test(`${r} has no axe violations in ${colorScheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(r);
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      });

  test("/print/resume has no axe violations in light mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/print/resume");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  for (const r of routes)
    test(`${r} does not overflow`, async ({ page }) => {
      await page.goto(r);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });
});
