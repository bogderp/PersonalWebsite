import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as {
  name: string;
  tagline: string;
};

test("home shows the name and tagline", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(site.name);
  await expect(page.getByText(site.tagline)).toBeVisible();
});

test("no request leaves the origin", async ({ page, baseURL }) => {
  const baseOrigin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== baseOrigin) foreign.push(r.url());
  });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(foreign).toEqual([]);
});

test("no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("unknown path serves the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page went off-piste.");
  await expect(page.getByRole("link", { name: "Back to the home page" })).toHaveAttribute(
    "href",
    "/",
  );
});

test("home has no render-blocking script", async ({ page }) => {
  await page.goto("/");
  const blocking = await page.locator("script").evaluateAll((els) =>
    els.filter((el) => {
      const s = el as HTMLScriptElement;
      return !s.noModule && s.type !== "module" && !s.async && !s.defer;
    }).length,
  );
  expect(blocking).toBe(0);
});
