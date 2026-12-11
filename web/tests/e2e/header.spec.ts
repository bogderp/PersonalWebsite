import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const read = (file: string) => readFileSync(join(contentDir, set, file), "utf8");
const site = parse(read("site.yaml")) as { name: string; contact: { linkedin: string; github: string } };
const flat = flattenStory(storySchema.parse(parse(read("story.yaml"))));
const form = flat.find((f) => f.beat.action === "contact")!.anchor;
const top = flat[0]!.anchor;
const hasLog = existsSync(join(contentDir, set, "build-log.yaml"));

for (const path of ["/", "/no-such-page"]) {
  test(`header links resolve on ${path} @both`, async ({ page }) => {
    await page.goto(path);
    const header = page.locator("header.site-header");
    const home = path === "/";
    await expect(header.getByRole("link", { name: site.name })).toHaveAttribute("href", home ? `#${top}` : "/");
    await expect(header.getByRole("link", { name: "Contact" })).toHaveAttribute("href", `${home ? "" : "/"}#${form}`);
    await expect(header.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", site.contact.linkedin);
    await expect(header.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", site.contact.github);
  });

  test(`header links About this site to /making-of when the set has a build log, and not otherwise on ${path} @both`, async ({ page }) => {
    await page.goto(path);
    const link = page.locator("header.site-header").getByRole("link", { name: "About this site" });
    if (hasLog) await expect(link).toHaveAttribute("href", "/making-of");
    else await expect(link).toHaveCount(0);
  });
}

test("the contact beat is the header Contact target and holds the form @both", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(`article.beat[id="${form}"] form#contact`)).toHaveCount(1);
});
