import { expect, test } from "@playwright/test";

test.describe("real content set @real", () => {
  test("home has no ask beat or See my work link, and the nav links Work", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#ask")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "See my work" })).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Work", exact: true }),
    ).toHaveCount(1);
  });

  // content/real/work holds case studies since the owner's content commit.
  test("the case-study work pages are built", async ({ request }) => {
    expect((await request.get("/work/factory-briefing-agent")).status()).toBe(200);
  });

  for (const path of ["/agents", "/about"])
    test(`${path} is served`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(200);
    });
});
