import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { built, LAYER_7, lit, mkState } from "./helpers/making-of";

// The fixed model's motion on the page's clock: the text scrolls, the model morphs on its own clock (owner).
// Frame-rate behaviour (dwell, morph, settle at 1-60 fps, the 40 px walk) is unit-tested in making-of-clock.test.ts.

async function ready(page: Page) {
  await installClock(page);
  await page.goto("/making-of");
  // A log without records renders no art, so the engine never boots and data-gl stays unset.
  test.skip((await page.locator("[data-mk-art]").count()) === 0, "this build log has no records");
  test.skip((await page.locator(LAYER_7).count()) === 0, "this build log has no Layer 7");
  await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: READY });
  test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
  await holdClock(page);
  await runUntil(page, async () => (await mkState(page)).morph === "settled" && (await built(page)).includes("ship"));
  await page.mouse.move(10, 450);
}

test.describe("making-of motion", () => {
  test.skip(({ browserName }) => browserName !== "chromium");

  test("jump-scrolled to Layer 7, the model shows the ship with its dots drawn @real", async ({ page }) => {
    await ready(page);
    // Layer 7 starts just under the 40% reading line, so the chapter above has left it: Layer 7 is what's read.
    await page.locator(LAYER_7).first().evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.42));
    // Dwell + 1.1 s morph + settle fit 2.5 s of the page's clock.
    await page.clock.runFor(2_500);
    expect(await mkState(page)).toEqual({ active: "ship", morph: "settled" });
    expect(await lit(page), "dots drawn where Layer 7 is shown").toBeGreaterThan(0.01);
  });
});
