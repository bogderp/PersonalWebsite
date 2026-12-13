import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
const canvas = (page: Page) => page.locator("canvas#particles");

async function open(page: Page, url: string) {
  await stubStatus(page);
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await expect(page.locator("#studio-panel")).toBeVisible();
}

/** Counts document loads after this point; a live control must leave it at 0 and keep the marker. */
async function watchLoads(page: Page) {
  let loads = 0;
  page.on("domcontentloaded", () => loads++);
  await page.evaluate(() => ((window as unknown as { __same: number }).__same = 1));
  return async () => {
    expect(loads, "document loads").toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __same?: number }).__same)).toBe(1);
    expect(await page.evaluate(() => performance.getEntriesByType("navigation").length)).toBe(1);
  };
}

test.describe("studio menu @both", () => {
  test("opens inside the viewport with the live readout beside it, not under it", async ({ page }) => {
    await open(page, "/?debug&layout=one");
    const vp = page.viewportSize()!;
    const box = (await page.locator(".studio").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    // The readout lives inside the Studio box, so the two can never overlap.
    await expect(page.locator(".studio .debug-panel")).toHaveCount(1);
    await expect(page.locator("details.studio-url")).not.toHaveAttribute("open");
  });

  test("a fireworks kind change applies at once without a navigation", async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, "/?debug");
    const same = await watchLoads(page);
    await page.locator('[data-param="fireworks"]').selectOption("willow");
    await expect(page).toHaveURL(/[?&]fireworks=willow/);
    // One lead away: the tour heads to the vantage and the clock says the show is coming.
    await expect(canvas(page)).toHaveAttribute("data-fireworks", /^(soon|open)$/, { timeout: 10_000 });
    await expect(canvas(page)).toHaveAttribute("data-shot", /^fireworks:watch/, { timeout: FIRST });
    await same();
  });

  test("a morph pin and an intro replay apply without a navigation", async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, "/?debug&layout=one");
    const same = await watchLoads(page);
    await page.locator('[data-param="morph"]').selectOption("traces");
    await expect(page).toHaveURL(/[?&]morph=traces/);
    await expect(canvas(page)).toHaveAttribute("data-morph", "traces");
    await page.evaluate(() => document.querySelectorAll("article.beat")[1]!.scrollIntoView({ block: "start" }));
    await expect(canvas(page)).toHaveAttribute("data-beat", "1", { timeout: 30_000 });
    await expect(canvas(page)).toHaveAttribute("data-style", "6", { timeout: 30_000 });
    await page.locator('[data-param="intro"]').selectOption("rain");
    await expect(canvas(page)).toHaveAttribute("data-intro", "rain");
    await expect(page).toHaveURL(/[?&]intro=rain/);
    await same();
  });

  test("quality level and trio arrangement apply without a navigation", async ({ page }) => {
    await open(page, "/?debug");
    const same = await watchLoads(page);
    await page.locator('[data-param="level"]').selectOption("4");
    await expect(canvas(page)).toHaveAttribute("data-level", "4");
    const trio = page.locator('[data-param="trio"]');
    if (page.viewportSize()!.width >= 1024) {
      await trio.selectOption("row");
      await expect(page.locator(".two-grid.trio").first()).not.toHaveClass(/\balt\b/);
      await trio.selectOption("spot");
      await expect(page.locator(".two-grid.trio").first()).toHaveClass(/trio-spot/);
    } else await expect(trio).toBeDisabled();
    await expect(page).toHaveURL(/[?&]level=4/);
    await same();
  });

  test("fly sends the tour to a landmark and pilot takes and hands back the camera, live", async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, "/?debug");
    const same = await watchLoads(page);
    const fly = page.locator('[data-param="fly"]');
    await expect(fly.locator("option")).not.toHaveCount(1, { timeout: FIRST });
    const lm = await fly.locator("option").nth(2).getAttribute("value");
    await fly.selectOption(lm!);
    await expect(canvas(page)).toHaveAttribute("data-shot", new RegExp(`^${lm}:`), { timeout: FIRST });
    const pilot = page.locator('[data-param="pilot"]');
    await pilot.click();
    await expect(pilot).toHaveAttribute("aria-pressed", "true");
    // Set only while a dev pilot flies, so it proves the camera is hand-flown now.
    await expect(canvas(page)).toHaveAttribute("data-eye", /,/, { timeout: 10_000 });
    await pilot.click();
    await expect(pilot).toHaveAttribute("aria-pressed", "false", { timeout: 5_000 });
    await same();
  });

  test("a boot-only URL param still reloads with it", async ({ page }) => {
    await open(page, "/?debug&layout=one");
    await page.locator("details.studio-url summary").click();
    await page.locator('[data-param="dots"]').selectOption("512");
    await page.waitForURL(/dots=512/);
  });

  test("wheel over the panel never moves the page", async ({ page }) => {
    test.skip(page.viewportSize()!.width < 1440, "desktop only");
    await open(page, "/?debug&layout=one");
    const box = (await page.locator("#studio-panel").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
