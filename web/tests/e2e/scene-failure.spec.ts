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

test("smooth scrolling that throws leaves the still frames", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "smooth scrolling is desktop only");
  const warnings: string[] = [];
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  // ScrollTrigger also listens for wheel; only the call from Lenis's chunk throws.
  await page.addInitScript(() => {
    const add = window.addEventListener.bind(window);
    window.addEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === "wheel" && !new Error().stack!.split("\n")[2]?.includes("triggers.")) throw new Error("stub smooth failure");
      return (add as (...a: unknown[]) => void)(type, ...rest);
    }) as typeof window.addEventListener;
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off", { timeout: 10_000 });
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  await expect.poll(() => page.locator(".hero .name").evaluate((el) => getComputedStyle(el).fontStretch)).toBe("125%");
  expect(warnings.filter((w) => w.includes("Scene motion failed"))).toHaveLength(1);
});
