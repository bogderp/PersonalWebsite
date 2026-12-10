import { expect, test, type Page } from "@playwright/test";
import { frameSnapshot, scrollThrough, waitForMotion } from "./helpers/motion";

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const fig = (page: Page) => page.locator('[data-scene="state"]');
const attr = (page: Page, sel: string, name: string) => fig(page).locator(sel).getAttribute(name);
const opacity = (page: Page, sel: string) =>
  fig(page).locator(sel).evaluate((e) => getComputedStyle(e).opacity);

test("before its scroll range the noise shows and the strip is empty", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  expect(await opacity(page, "path.noise")).toBe("1");
  expect(await opacity(page, "path.step")).toBe("0");
  const a = await fig(page)
    .locator(".strip span")
    .first()
    .evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
  expect(a).toBeLessThan(0.05);
});

test("mid-range the noise is part way to the steps", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "pins only on desktop");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const noiseD = await attr(page, "path.noise", "d");
  const stepD = await attr(page, "path.step", "d");
  const y = await page.evaluate(() => {
    const spacer = document.querySelector('[data-scene="state"]')!.closest(".pin-spacer") as HTMLElement;
    const top = spacer.getBoundingClientRect().top + scrollY;
    const length = innerHeight * 1.5;
    return top + 0.25 * length;
  });
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(1500);
  const mid = await attr(page, "path.noise", "d");
  expect(mid).not.toBe(noiseD);
  expect(mid).not.toBe(stepD);
  expect(await attr(page, "path.step", "d")).toBe(stepD);
});

test("past its range it is the still frame", async ({ page, browser }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const stepD = await attr(page, "path.step", "d");
  await scrollThrough(page);
  const live = await frameSnapshot(fig(page));
  expect(await attr(page, "path.step", "d")).toBe(stepD);
  expect(await opacity(page, "path.noise")).toBe("0");

  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const p = await ctx.newPage();
  await p.goto("/");
  const still = await frameSnapshot(p.locator('[data-scene="state"]'));
  expect(await p.locator('[data-scene="state"] path.step').getAttribute("d")).toBe(stepD);
  await ctx.close();
  expect(live).toEqual(still);
});

test("the legend and caption never animate", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const styles = () =>
    Promise.all([attr(page, ".legend", "style"), attr(page, "figcaption", "style")]);
  expect(await styles()).toEqual([null, null]);
  await scrollThrough(page);
  expect(await styles()).toEqual([null, null]);
});
