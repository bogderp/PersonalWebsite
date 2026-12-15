import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
const canvas = (page: Page) => page.locator("canvas#particles");
const state = (page: Page) => canvas(page).evaluate((c: HTMLElement) => ({ phase: c.dataset.fireworks ?? "", shot: c.dataset.shot ?? "" }));

test.describe("fireworks show @real", () => {
  test("?fireworks=now queues the tour to the fireworks vantage and holds it through the finale", async ({ page }) => {
    test.setTimeout(240_000);
    await stubStatus(page);
    // Triple speed: the whole show plays in under 30 s of test time.
    await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(3)));
    await page.goto("/?fireworks=now");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await page.evaluate(() => document.querySelector('article.beat[data-camera="fly"]')!.scrollIntoView({ block: "start" }));
    await expect(canvas(page)).toHaveAttribute("data-shot", /^fireworks:watch/, { timeout: FIRST });
    const seen = new Set<string>();
    // At the vantage before the show opens, and never off it until the finale and coda are over.
    for (let s = await state(page); !seen.has("coda") || s.phase !== "middle"; s = await state(page)) {
      seen.add(s.phase);
      expect(s.shot, `phase ${s.phase}`).toMatch(/^fireworks:watch/);
      await page.waitForTimeout(150);
    }
    expect([...seen]).toEqual(expect.arrayContaining(["open", "middle", "finale", "coda"]));
    // Then the tour resumes on a landmark.
    await expect(canvas(page)).not.toHaveAttribute("data-shot", /^fireworks/, { timeout: 30_000 });
  });
});
