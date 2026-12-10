import { existsSync, readFileSync } from "node:fs";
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

const hasLog = existsSync(join(contentDir, set, "build-log.yaml"));
const chicago = /formation:\s*chicago\b/.test(readFileSync(join(contentDir, set, "story.yaml"), "utf8"));

for (const path of ["/", "/no-such-page"]) {
  test(`footer links About this site to /making-of when the set has a build log, and not otherwise on ${path} @both`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator("footer.site-footer").getByRole("link", { name: "About this site" });
    if (hasLog) await expect(link).toHaveAttribute("href", "/making-of");
    else await expect(link).toHaveCount(0);
    const links = await page.locator("footer.site-footer a").allTextContents();
    if (hasLog) expect(links.slice(0, 4)).toEqual(["Contact", "GitHub", "LinkedIn", "About this site"]);
  });

  test(`footer carries the map credit itself when there is no /making-of page on ${path} @both`, async ({ page }) => {
    await page.goto(path);
    const credit = page.locator("footer.site-footer [data-osm-credit]");
    if (chicago && !hasLog) {
      await expect(credit).toHaveText("Map data © OpenStreetMap contributors");
      await expect(credit.getByRole("link")).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    } else {
      await expect(credit).toHaveCount(0);
    }
  });
}

test("no /making-of page is built without a build log @both", async ({ request }) => {
  expect((await request.get("/making-of")).status()).toBe(hasLog ? 200 : 404);
});
