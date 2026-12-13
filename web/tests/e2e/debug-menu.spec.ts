import { expect, test } from "@playwright/test";

test.describe("params menu", () => {
  test("fits without scrolling at 1280x720 and a select applies at once", async ({ page }) => {
    test.skip(page.viewportSize()!.width < 1440, "desktop only");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/?debug&layout=one");
    await page.getByRole("button", { name: "params", exact: true }).click();
    const list = page.locator("#debug-params-list");
    await expect(list).toBeVisible();
    const fit = await list.evaluate((e) => [e.scrollHeight, e.clientHeight]);
    expect(fit[0]).toBeLessThanOrEqual(fit[1]!);
    await page.getByLabel("?dots").selectOption("512");
    await page.waitForURL(/dots=512/);
  });

  test("wheel over the panel never moves the page", async ({ page }) => {
    test.skip(page.viewportSize()!.width < 1440, "desktop only");
    await page.goto("/?debug&layout=one");
    await page.getByRole("button", { name: "params", exact: true }).click();
    const box = (await page.locator("#debug-params-list").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
