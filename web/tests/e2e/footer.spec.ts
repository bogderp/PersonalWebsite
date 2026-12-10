import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as {
  contact: { email: string; linkedin: string; github: string };
  nameplate: { model: string };
};

for (const path of ["/", "/no-such-page"]) {
  test.describe(path, () => {
    test("footer nameplate shows the model", async ({ page }) => {
      await page.goto(path);
      const plate = page.locator("footer [data-nameplate]");
      await expect(plate).toBeVisible();
      await expect(plate).toContainText(site.nameplate.model);
    });
    test("footer links resolve", async ({ page }) => {
      await page.goto(path);
      const plate = page.locator("footer [data-nameplate]");
      await expect(plate.getByRole("link", { name: "Email" })).toHaveAttribute("href", `mailto:${site.contact.email}`);
      await expect(plate.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", site.contact.linkedin);
      await expect(plate.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", site.contact.github);
      await expect(plate.getByRole("link", { name: "Resume" })).toHaveAttribute("href", "/resume.pdf");
    });
  });
}

test("footer plate fields sit two per row on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  const dts = page.locator("footer [data-nameplate] dt");
  const [a, b, c] = await Promise.all([0, 1, 2].map((i) => dts.nth(i).boundingBox()));
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
  expect(c!.y).toBeGreaterThan(a!.y);
});

test("footer rivets keep clear of the plate text", async ({ page }) => {
  await page.goto("/");
  const gap = await page.locator("footer [data-nameplate]").evaluate((plate) => {
    const box = (e: Element) => e.getBoundingClientRect();
    const near = (a: DOMRect, b: DOMRect) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
    const text = [...plate.querySelectorAll("dt, dd, a")].map(box);
    return Math.min(...[...plate.querySelectorAll(".rivet")].flatMap((r) => text.map((t) => near(box(r), t))));
  });
  expect(gap).toBeGreaterThanOrEqual(6);
});
