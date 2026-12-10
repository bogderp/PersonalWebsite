import { expect, test } from "@playwright/test";

test("a scene whose mount throws leaves the still frames, not half-built motion", async ({ page }) => {
  const errors: string[] = [];
  const warnings: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  await page.route("**/signal.*.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: 'export const scene = { mount() { throw new Error("stub mount failure"); } };',
    }),
  );
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off", { timeout: 10_000 });
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  await expect.poll(() => page.locator(".hero .name").evaluate((el) => getComputedStyle(el).fontStretch)).toBe("125%");
  expect(warnings.filter((w) => w.includes("stub mount failure"))).toHaveLength(1);
  expect(errors).toEqual([]);
});
