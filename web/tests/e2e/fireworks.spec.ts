import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { stubStatus } from "./helpers/api";

const canvas = (page: Page) => page.locator("canvas#particles");
const state = (page: Page) => canvas(page).evaluate((c: HTMLElement) => ({ phase: c.dataset.fireworks ?? "", shot: c.dataset.shot ?? "" }));

test.describe("fireworks show @real", () => {
  test("?fireworks=now queues the tour to the fireworks vantage and holds it through the finale", async ({ page }) => {
    await stubStatus(page);
    // Triple speed: the whole show plays in fewer page frames. The show's schedule is unit-tested (fireworks.test.ts).
    await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(3)));
    await installClock(page);
    await page.goto("/?fireworks=now");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
    await holdClock(page);
    await page.evaluate(() => document.querySelector('article.beat[data-camera="fly"]')!.scrollIntoView({ block: "start" }));
    await runUntil(page, async () => (await state(page)).shot.startsWith("fireworks:watch"));
    const seen = new Set<string>();
    // At the vantage before the show opens, and never off it until the finale and coda are over; sampled on the page clock.
    for (let s = await state(page); !seen.has("coda") || s.phase !== "middle"; s = await state(page)) {
      seen.add(s.phase);
      expect(s.shot, `phase ${s.phase}`).toMatch(/^fireworks:watch/);
      await page.clock.runFor(150);
    }
    expect([...seen]).toEqual(expect.arrayContaining(["open", "middle", "finale", "coda"]));
    // Then the tour resumes on a landmark.
    await runUntil(page, async () => !(await state(page)).shot.startsWith("fireworks"));
  });
});
