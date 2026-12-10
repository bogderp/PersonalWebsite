import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as {
  contact: { linkedin: string; github: string };
};

for (const path of ["/", "/no-such-page"]) {
  test(`footer links resolve on ${path}`, async ({ page }) => {
    await page.goto(path);
    const footer = page.locator("footer.site-footer");
    await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/about#contact");
    await expect(footer.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", site.contact.linkedin);
    await expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", site.contact.github);
  });
}
