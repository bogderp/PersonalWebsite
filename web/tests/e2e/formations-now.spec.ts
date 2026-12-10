import { expect, test, type Locator, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });

async function toBeat(beat: Locator) {
  await beat.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
  await expect.poll(() => beat.evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: 8000 }).toBeLessThanOrEqual(4);
}

async function expectClickable(page: Page, link: Locator, href: RegExp) {
  await link.scrollIntoViewIfNeeded();
  const box = (await link.boundingBox())!;
  const top = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest("a")?.getAttribute("href") ?? null,
    [box.x + box.width / 2, box.y + box.height / 2],
  );
  expect(top, "the link, not the canvas, is under its centre").toMatch(href);
  await link.click();
  await expect(page).toHaveURL(href);
}

test.describe("now and how I work formations @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
  });

  test("the ask beat's button stays above the canvas and clickable", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const beat = page.locator('article.beat[data-camera="ask"]');
    await toBeat(beat);
    await expect(page.locator("canvas#particles")).toHaveAttribute("aria-hidden", "true");
    await expectClickable(page, beat.locator(".ask-invite a"), /\/agents$/);
  });

  test("the built beat's more-link to /agents is clickable over the canvas", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const beat = page.locator('article.beat[data-formation="agent-paths"]:not([data-focus])');
    await toBeat(beat);
    await expectClickable(page, beat.locator('a.more[href="/agents"]'), /\/agents$/);
  });

  test("scrolling the stage beats builds each agent-paths key once", async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __builds: string[] }).__builds = seen;
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, m: { id?: string; ctx?: { focus?: number } }, ...rest: never[]) {
        if (m && typeof m === "object" && m.id) seen.push(`${m.id}${m.ctx?.focus ? `--f${m.ctx.focus}` : ""}`);
        return (post as (...a: unknown[]) => void).call(this, m, ...rest);
      } as typeof post;
    });
    await page.goto("/");
    await ready(page);
    const beats = page.locator('article.beat[data-formation="agent-paths"]');
    const keys = await beats.evaluateAll((els) => els.map((e) => `agent-paths${(e as HTMLElement).dataset.focus ? `--f${(e as HTMLElement).dataset.focus}` : ""}`));
    expect(keys.length).toBeGreaterThan(1);
    for (let i = 0; i < keys.length; i++) {
      await toBeat(beats.nth(i));
      await page.waitForTimeout(150);
    }
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __builds: string[] }).__builds), { timeout: FIRST })
      .toEqual(expect.arrayContaining(keys));
    const builds = await page.evaluate(() => (window as unknown as { __builds: string[] }).__builds);
    for (const k of keys) expect(builds.filter((b) => b === k), `${k} built once`).toHaveLength(1);
  });
});
