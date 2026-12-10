import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { stubStatus } from "./helpers/api";
import { jsResources } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url));
const flat = flattenStory(storySchema.parse(parse(readFileSync(dir + "story.yaml", "utf8"))));
const CAREER = ["helix", "helix-unwind", "network", "network-web", "mosaic", "mosaic-streams"];
const beats = flat.filter((f) => CAREER.includes(f.beat.formation));
const FIRST = 60_000;

test.describe("career formations @both", () => {
  test("scrolling through the career beats builds each formation once without errors", async ({ page }) => {
    test.setTimeout(120_000);
    const errors: Error[] = [];
    page.on("pageerror", (e) => errors.push(e));
    await stubStatus(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    for (const f of beats) {
      await page.evaluate((i) => {
        const el = document.querySelectorAll("[data-formation]")[i]!;
        scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.1);
      }, flat.indexOf(f));
      await expect(page.locator("canvas#particles")).toHaveAttribute("data-beat", String(f.index), { timeout: 15_000 });
      await page.waitForTimeout(400);
    }
    const chunks = (await jsResources(page)).filter((p) => /\/(helix|network|mosaic)[.-][^/]*\.js$/.test(p));
    const wanted = new Set(beats.map((b) => b.beat.formation.split("-")[0]));
    expect(chunks.length).toBe(wanted.size);
    expect(errors).toEqual([]);
  });
});
