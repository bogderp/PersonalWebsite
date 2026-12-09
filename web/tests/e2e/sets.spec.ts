import { expect, test } from "@playwright/test";

test.describe("real content set @real", () => {
  test("home omits the work and ask sections and their links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#work")).toHaveCount(0);
    await expect(page.locator("#ask")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "See my work" })).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Work", exact: true }),
    ).toHaveCount(0);
  });

  test("no work page is built", async ({ request }) => {
    expect((await request.get("/work/factory-briefing-agent")).status()).toBe(404);
  });

  for (const path of ["/agents", "/about", "/resume.pdf"])
    test(`${path} is served`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(200);
    });
});
