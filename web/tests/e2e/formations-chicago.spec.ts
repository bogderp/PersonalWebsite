import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { stubStatus } from "./helpers/api";
import { domIndex } from "./helpers/beats";
import { expectLoadedOnce, trackLoads } from "./helpers/loads";

const FIRST = 60_000;
const dir = join(process.env.CONTENT_DIR ?? "../content", process.env.CONTENT_SET ?? "example");
const contact = flattenStory(storySchema.parse(parse(readFileSync(join(dir, "story.yaml"), "utf8")))).find(
  (f) => f.beat.action === "contact",
)!;
const canvas = (page: Page) => page.locator("canvas#particles");
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });

test.describe("chicago formation @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
    await trackLoads(page);
    // The fixture set has no Chicago act with these beats.
    await page.goto("/");
    test.skip((await page.locator("#chicago-fountain").count()) === 0, "content has no chicago fountain beat");
  });

  test("a deep link to the fountain beat activates its camera", async ({ page }) => {
    await page.goto("/#chicago-fountain");
    await ready(page);
    const beat = page.locator("article.beat#chicago-fountain");
    await expect(beat).toHaveAttribute("data-formation", "chicago");
    await expect(canvas(page)).toHaveAttribute("data-camera", "fountain");
    await expect(canvas(page)).toHaveAttribute("data-beat", await domIndex(beat));
    await expectLoadedOnce(page, ["chicago"]);
  });

  for (const scheme of ["dark", "light"] as const) {
    test(`the contact form stays readable and usable over it in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      let sent: Record<string, unknown> = {};
      await page.route("**/api/contact", (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { status: "sent" } });
      });
      await page.goto(`/#${contact.anchor}`);
      await ready(page);
      // Phones keep the form behind a button while the city is drawn.
      if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: "Write me a message" }).click();
      const form = page.locator("form#contact");
      await form.scrollIntoViewIfNeeded();
      await expect(canvas(page)).toHaveAttribute("data-camera", contact.beat.camera!);
      await expect(canvas(page)).toHaveAttribute("data-beat", await domIndex(page.locator(`article.beat#${contact.anchor}`)));

      // The canvas never sits on top of a control, so every field is reachable by pointer.
      for (const name of ["Name", "Email", "Message"]) {
        const box = (await page.getByLabel(name).boundingBox())!;
        const hit = await page.evaluate(
          ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest("form#contact"),
          [box.x + box.width / 2, box.y + box.height / 2],
        );
        expect(hit, `${name} is not covered`).toBe(true);
      }

      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(axe.violations).toEqual([]);

      await page.getByLabel("Name").fill("Ada Example");
      await page.getByLabel("Email").fill("ada@example.com");
      await page.getByLabel("Message").fill("Hello, this is a long enough note.");
      await page.getByRole("button", { name: "Send message" }).click();
      await expect(form.locator("[data-status]")).toHaveText("Thanks, your message is on its way.");
      expect(sent).toMatchObject({ name: "Ada Example", return: "/" });
    });
  }
});
