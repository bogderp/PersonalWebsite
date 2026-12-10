import { expect, test, type Browser, type Page } from "@playwright/test";
import { frameSnapshot, scrollThrough, waitForMotion } from "./helpers/motion";

const root = (page: Page) => page.locator('[data-scene="career"]');
const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const isWide = (name: string) => name === "w1440";

async function boxes(page: Page, sel: string) {
  return page.locator(`[data-scene="career"] ${sel}`).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return { left: r.left, width: r.width, cssLeft: cs.left, cssWidth: cs.width };
    }),
  );
}

async function noJs(browser: Browser, page: Page, read: (p: Page) => Promise<unknown>) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const p = await ctx.newPage();
  await p.goto("/");
  const out = await read(p);
  await ctx.close();
  return out;
}

test("bands start as one even strip, then land on their dates", async ({ page, browser }, info) => {
  const wide = isWide(info.project.name);
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const itemSel = wide ? "a.band" : ".fill";
  const strip = await page.locator(`[data-scene="career"] ${wide ? ".strip" : ".narrow .track"}`).first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, width: r.width };
  });
  const start = await boxes(page, itemSel);
  const n = start.length;
  start.forEach((b, i) => {
    const gap = wide ? 2 : 0;
    expect(Math.abs(b.left - (strip.left + (i * strip.width) / n))).toBeLessThanOrEqual(2 + (wide ? 2 : 0));
    expect(Math.abs(b.width - (strip.width / n - gap))).toBeLessThanOrEqual(2);
  });

  await scrollThrough(page);
  const end = await boxes(page, itemSel);
  const off = (await noJs(browser, page, (p) => boxes(p, itemSel))) as typeof end;
  expect(await frameSnapshot(root(page))).toEqual(
    (await noJs(browser, page, (p) => frameSnapshot(root(p)))) as Awaited<ReturnType<typeof frameSnapshot>>,
  );
  end.forEach((b, i) => {
    expect(b.cssWidth).toBe(off[i]!.cssWidth);
    expect(b.cssLeft).toBe(off[i]!.cssLeft);
  });
});

test("wide labels read as state codes, then decode into names", async ({ page, browser }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  if (isWide(info.project.name)) {
    const labels = page.locator('[data-scene="career"] .label');
    const before = await labels.allTextContents();
    expect(before.length).toBeGreaterThan(0);
    for (const t of before) expect(t).toBe("RUN");
    await scrollThrough(page);
    const off = (await noJs(browser, page, (p) => p.locator('[data-scene="career"] .label').allTextContents())) as string[];
    expect(await labels.allTextContents()).toEqual(off);
  } else {
    const links = page.locator('[data-scene="career"] .narrow a');
    const before = await links.allTextContents();
    await scrollThrough(page);
    expect(await links.allTextContents()).toEqual(before);
  }
});

test("a focused band link is visible at full size", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const link = page.locator('[data-scene="career"] a.band').first();
  await link.focus();
  await page.waitForTimeout(1000);
  await expect(link).toBeInViewport();
  expect((await link.boundingBox())!.width).toBeGreaterThan(10);
});

test("a mouse press on a band link follows it", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const link = page.locator('[data-scene="career"] a.band').first();
  const href = await link.getAttribute("href");
  await link.click();
  await page.waitForURL(`**${href}`);
});

for (const [width, mode, sel] of [
  [1024, "desktop", 'a.band'],
  [375, "mobile", ".narrow a"],
] as const) {
  test(`a touch tap on a career link follows it at ${width}`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true, isMobile: width < 768, baseURL: baseURL! });
    const page = await ctx.newPage();
    await page.goto("/");
    await waitForMotion(page, mode);
    const link = page.locator(`[data-scene="career"] ${sel}`).first();
    const href = await link.getAttribute("href");
    await link.tap();
    await page.waitForURL(`**${href}`);
    await ctx.close();
  });
}

test("/about's career scene never animates", async ({ page }) => {
  await page.goto("/about");
  await page.waitForTimeout(500);
  await expect(root(page)).not.toHaveAttribute("data-animate");
  const styles = () => root(page).locator(".band, .fill, .promo, .notch, .years").evaluateAll((els) => els.map((e) => e.getAttribute("style")));
  const before = await styles();
  await scrollThrough(page);
  expect(await styles()).toEqual(before);
  await expect(root(page).locator(".strip")).not.toHaveClass(/as-strip/);
});
