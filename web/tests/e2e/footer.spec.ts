import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const hasLog = existsSync(join(contentDir, set, "build-log.yaml"));
const chicago = /formation:\s*chicago\b/.test(readFileSync(join(contentDir, set, "story.yaml"), "utf8"));

for (const path of ["/", "/no-such-page"]) {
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
