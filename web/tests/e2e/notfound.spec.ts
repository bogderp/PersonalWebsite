import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("unknown path serves the 404 page @both", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page went off-piste.");
  await expect(page.getByRole("link", { name: "Back to the home page" })).toHaveAttribute("href", "/");
});

test("404 is noindex with no canonical @both", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.locator("[data-emblem]")).toHaveAttribute("aria-hidden", "true");
});

test("404 paints the dark ground even when the browser prefers light @both", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/no-such-page");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(8, 8, 12)");
});

test("404 has no horizontal overflow @both", async ({ page }) => {
  await page.goto("/no-such-page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("404 passes axe @both", async ({ page }) => {
  await page.goto("/no-such-page");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
