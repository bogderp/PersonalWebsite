import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("unknown path serves the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page went off-piste.");
  await expect(page.getByRole("link", { name: "Back to the home page" })).toHaveAttribute("href", "/");
});

test("404 draws the off-piste signal and is noindex", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.locator('[data-scene="off-piste"] svg path').first()).toBeAttached();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test("on desktop the trace starts at the text column", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "the column shift applies from 1024px");
  await page.goto("/no-such-page");
  const left = (sel: string) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().left);
  expect(Math.abs((await left("[data-scene=off-piste] svg")) - (await left("h1")))).toBeLessThanOrEqual(1);
});

test("404 has no horizontal overflow", async ({ page }) => {
  await page.goto("/no-such-page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`404 passes axe in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/no-such-page");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}
