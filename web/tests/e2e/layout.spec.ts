import { expect, test } from "@playwright/test";

test("main nav links every page", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, href] of [
    ["Work", "/#work"],
    ["Agents", "/agents"],
    ["About", "/about"],
    ["Resume", "/resume.pdf"],
  ] as const)
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
});

test("light paints aluminum and dark paints gun-metal", async ({ page }) => {
  await page.goto("/");
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(await bg()).toBe("rgb(236, 238, 236)");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await bg()).toBe("rgb(31, 40, 51)");
});

test("keyboard focus is visible", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  const o = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return [s.outlineStyle, parseFloat(s.outlineWidth)] as const;
  });
  expect(o[0]).toBe("solid");
  expect(o[1]).toBeGreaterThanOrEqual(3);
});

for (const path of ["/", "/no-such-page"]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("the andon light sits in the header on every page", async ({ page }) => {
  for (const p of ["/", "/no-such-page"]) {
    await page.goto(p);
    await expect(page.locator("header [data-andon]")).toHaveCount(1);
  }
});
