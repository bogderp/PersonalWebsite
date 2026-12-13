import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
const canvas = (page: Page) => page.locator("canvas#particles");
const isPhone = (page: Page) => page.viewportSize()!.width < 768;
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });

// The director's screen index for a hash: grouped beats (duo/trio) share one screen on desktop.
const beatAt = (page: Page, hash: string) =>
  page.evaluate((h) => {
    const el = document.getElementById(h)!;
    const inner = el.matches("article.beat, .two-cell") ? el : el.querySelector("article.beat, .two-cell")!;
    return [...document.querySelectorAll("article.beat")].indexOf(inner.closest("article.beat")!);
  }, hash);
const lastScreen = (page: Page) => page.evaluate(() => document.querySelectorAll("article.beat").length - 1);

async function openRail(page: Page) {
  if (isPhone(page)) await page.locator("nav.timeline button[popovertarget=story-sheet]").click();
}
const railLinks = (page: Page) => page.locator(isPhone(page) ? "#story-sheet a" : "nav.timeline ol.acts a");

test.describe("fast path @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
  });

  test("header Contact lands on the last beat and the director settles there", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const contact = page.locator("header.site-header").getByRole("link", { name: "Contact" });
    const hash = (await contact.getAttribute("href"))!.slice(1);
    const last = await lastScreen(page);
    expect(await beatAt(page, hash)).toBe(last);
    await contact.click();
    await expect(canvas(page)).toHaveAttribute("data-beat", String(last), { timeout: 30_000 });
    await expect(canvas(page)).toHaveAttribute("data-jump", "", { timeout: 30_000 });
    await expect(page.locator(`article.beat[id="${hash}"]`)).toBeInViewport();
  });

  test("every rail link lands on its beat and the director settles there", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/");
    await ready(page);
    await openRail(page);
    const hrefs = [...new Set(await railLinks(page).evaluateAll((a) => a.map((x) => x.getAttribute("href")!.slice(1))))];
    expect(hrefs.length).toBeGreaterThan(8);
    for (const h of hrefs) {
      const link = railLinks(page).and(page.locator(`[href="#${h}"]`)).first();
      if (isPhone(page) && !(await page.locator("#story-sheet").isVisible())) await openRail(page);
      await link.click({ force: !isPhone(page) });
      const want = await beatAt(page, h);
      await expect(canvas(page), `#${h}`).toHaveAttribute("data-beat", String(want), { timeout: 30_000 });
      await expect(canvas(page)).toHaveAttribute("data-jump", "", { timeout: 30_000 });
    }
  });

  test("the last act's rail dot is larger than the others", async ({ page }) => {
    test.skip(isPhone(page), "desktop dots only");
    await page.goto("/");
    const size = (sel: string) => page.locator(sel).evaluate((e) => parseFloat(getComputedStyle(e, "::before").width));
    expect(await size("nav.timeline ol.acts a.act-link[data-end]")).toBeGreaterThan(await size("nav.timeline ol.acts a.act-link:not([data-end]) >> nth=0"));
  });
});

test.describe("riddle spike @both", () => {
  test("is absent from the DOM without ?riddle=1", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("article.beat").first()).toBeAttached();
    await expect(page.locator(".egg-riddle")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("What do helicopters do");
  });

  test("shows one quiet line on the Chicago beat with ?riddle=1, without shifting layout", async ({ page }) => {
    await page.goto("/");
    const beat = page.locator('article.beat[data-formation="chicago"][data-camera="overview"]');
    const heightOff = await beat.evaluate((b) => b.getBoundingClientRect().height);
    await page.goto("/?riddle=1");
    const riddle = page.locator(".egg-riddle");
    await expect(riddle).toHaveCount(1);
    await expect(beat.locator(".egg-riddle")).toHaveText("Something's hidden here. What do helicopters do?");
    expect(await beat.evaluate((b) => b.getBoundingClientRect().height)).toBe(heightOff);
    const anim = await riddle.evaluate((e) => {
      const s = getComputedStyle(e);
      return [s.animationName, s.boxShadow, s.outlineStyle, s.filter];
    });
    expect(anim).toEqual(["none", "none", "none", "none"]);
  });
});
