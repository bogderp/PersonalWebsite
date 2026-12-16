import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { afterFrames, stubStatus } from "./helpers/api";

const canvas = (page: Page) => page.locator("canvas#particles");

// "At once" is checked on the page clock: the change must show within a second of page time, at any machine speed.
async function open(page: Page, url: string) {
  await stubStatus(page);
  await installClock(page);
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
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
    expect(await page.evaluate(() => ((window as unknown as { __perf?: Performance }).__perf ?? performance).getEntriesByType("navigation").length)).toBe(1);
  };
}

type Rect = { x: number; y: number; width: number; height: number; what: string };

/** Visible page UI the closed Studio must stay clear of: every fixed element plus copy, cues and buttons. */
const pageUi = (page: Page) =>
  page.evaluate(() => {
    const vw = innerWidth;
    const vh = innerHeight;
    const out: Rect[] = [];
    const seen = new Set<Element>();
    const add = (el: Element) => {
      if (seen.has(el) || el.closest(".studio")) return;
      seen.add(el);
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return;
      for (const r of el.getClientRects()) {
        // Full-screen layers (canvas, veils, survey tags) sit under or behind everything by design.
        if (r.width >= vw && r.height >= vh) continue;
        if (r.width && r.height && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw)
          out.push({ x: r.x, y: r.y, width: r.width, height: r.height, what: `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}` });
      }
    };
    for (const el of document.querySelectorAll("body *")) if (getComputedStyle(el).position === "fixed") add(el);
    for (const el of document.querySelectorAll(".site-header, .acts a, .rail, .beat-copy > *, a.see, .cheat-btn, .cheat-panel, .debug-panel")) add(el);
    return out;
  });

const hits = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe("studio collision @both", () => {
  // hello, the Chicago overview, and the fly-by contact beat ("See the view", the helicopter egg button).
  for (const [name, beat] of [["hello", 0], ["chicago", 16], ["fly-by contact", 17]] as const)
    test(`closed, only the tab shows and it touches nothing on the ${name} beat`, async ({ page }) => {
      await stubStatus(page);
      await page.addInitScript(() => localStorage.setItem("site-unlock", "1"));
      await page.goto("/?debug");
      await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
      await page.evaluate((b) => document.querySelector(`article[data-beat="${b}"]`)!.scrollIntoView({ block: "start" }), beat);
      await afterFrames(page, 30);
      await expect(page.locator(".cheat-btn")).toBeVisible();
      const tab = page.getByRole("button", { name: "Studio", exact: true });
      await expect(tab).toBeVisible();
      await expect.soft(page.locator(".debug-panel")).toHaveCount(0);
      const shown = await page.locator(".studio > :not(.studio-tab)").evaluateAll((els) => els.filter((e) => (e as HTMLElement).checkVisibility?.()).map((e) => e.className));
      expect.soft(shown, "Studio parts visible while closed").toEqual([]);
      const t = { ...(await tab.boundingBox())!, what: "tab" };
      const vp = page.viewportSize()!;
      expect(t.x >= 0 && t.y >= 0 && t.x + t.width <= vp.width && t.y + t.height <= vp.height, "tab inside the viewport").toBe(true);
      const clash = (await pageUi(page)).filter((r) => hits(t, r)).map((r) => r.what);
      expect(clash, "page UI under the closed tab").toEqual([]);
    });

  test("open, the sheet stays clear of the header and the rail, and Esc returns focus to the tab", async ({ page }) => {
    await open(page, "/?debug");
    const vp = page.viewportSize()!;
    // Measured once the open transition has finished; a fixed wait is too short while the page draws on the CPU.
    const panel = page.locator("#studio-panel");
    await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const s = { ...(await panel.boundingBox())!, what: "sheet" };
    expect(s.x >= 0 && s.y >= 0 && s.x + s.width <= vp.width && s.y + s.height <= vp.height, "sheet inside the viewport").toBe(true);
    if (vp.width >= 768) {
      for (const sel of [".site-header", ".acts a"])
        for (const r of await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON())))
          expect(hits(s, { ...r, what: sel }), `sheet covers ${sel}`).toBe(false);
    }
    await expect(page.locator("#studio-panel .studio-read dd").first()).not.toBeEmpty();
    await expect(page.locator("details.studio-url")).not.toHaveAttribute("open");
    await page.keyboard.press("Escape");
    await expect(page.locator("#studio-panel")).toBeHidden();
    const tab = page.getByRole("button", { name: "Studio", exact: true });
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("studio menu @both", () => {

  test("a fireworks kind change applies at once without a navigation", async ({ page }) => {
    await open(page, "/?debug");
    const same = await watchLoads(page);
    await holdClock(page);
    await page.locator('[data-param="fireworks"]').selectOption("willow");
    await expect(page).toHaveURL(/[?&]fireworks=willow/);
    // A live force starts the show at once (fireworks.test.ts): within a second of page time it is on.
    await page.clock.runFor(1_000);
    await expect(canvas(page)).toHaveAttribute("data-fireworks", /^(soon|open|middle|finale)$/);
    await runUntil(page, async () => /^fireworks:watch/.test((await canvas(page).getAttribute("data-shot")) ?? ""));
    await same();
  });

  test("a fly pick during a fireworks watch goes to the landmark at once", async ({ page }) => {
    await open(page, "/?debug&fireworks=now");
    const fly = page.locator('[data-param="fly"]');
    await expect(fly.locator("option")).not.toHaveCount(1, { timeout: READY });
    await page.evaluate(() => document.querySelector('article.beat[data-camera="fly"]')!.scrollIntoView({ block: "start" }));
    await expect(canvas(page)).toHaveAttribute("data-shot", /^fireworks:watch/, { timeout: READY });
    await expect(canvas(page)).toHaveAttribute("data-fireworks", /^(open|middle)$/, { timeout: READY });
    const lm = await fly.locator("option").nth(2).getAttribute("value");
    await holdClock(page);
    await fly.selectOption(lm!);
    await page.clock.runFor(1_000);
    await expect(canvas(page)).toHaveAttribute("data-shot", new RegExp(`^${lm}:`));
  });

  test("pilot takes the camera during a fireworks watch", async ({ page }) => {
    await open(page, "/?debug&fireworks=now");
    await page.evaluate(() => document.querySelector('article.beat[data-camera="fly"]')!.scrollIntoView({ block: "start" }));
    await expect(canvas(page)).toHaveAttribute("data-fireworks", /^(open|middle)$/, { timeout: READY });
    // The boot show runs before the city flight exists; the watch shot proves the camera is on it.
    await expect(canvas(page)).toHaveAttribute("data-shot", /^fireworks:watch/, { timeout: READY });
    const pilot = page.locator('[data-param="pilot"]');
    await holdClock(page);
    await pilot.click();
    await expect(pilot).toHaveAttribute("aria-pressed", "true");
    await page.clock.runFor(1_000);
    await expect(canvas(page)).toHaveAttribute("data-eye", /,/);
  });

  test("a morph pin and an intro replay apply without a navigation", async ({ page }) => {
    await open(page, "/?debug&layout=one");
    const same = await watchLoads(page);
    await page.locator('[data-param="morph"]').selectOption("traces");
    await expect(page).toHaveURL(/[?&]morph=traces/);
    await expect(canvas(page)).toHaveAttribute("data-morph", "traces");
    await page.evaluate(() => document.querySelectorAll("article.beat")[1]!.scrollIntoView({ block: "start" }));
    await expect(canvas(page)).toHaveAttribute("data-beat", "1", { timeout: READY });
    await expect(canvas(page)).toHaveAttribute("data-style", "6", { timeout: READY });
    await page.locator('[data-param="intro"]').selectOption("rain");
    await expect(canvas(page)).toHaveAttribute("data-intro", "rain");
    await expect(page).toHaveURL(/[?&]intro=rain/);
    await same();
  });

  test("quality level and trio arrangement apply without a navigation", async ({ page }) => {
    await open(page, "/?debug");
    const same = await watchLoads(page);
    await page.locator(`[data-param="level"] [data-value="4"]`).click();
    await expect(canvas(page)).toHaveAttribute("data-level", "4");
    const trio = page.locator('[data-param="trio"]');
    if (page.viewportSize()!.width >= 1024) {
      await trio.locator(`[data-value="row"]`).click();
      await expect(page.locator(".two-grid.trio").first()).not.toHaveClass(/\balt\b/);
      await trio.locator(`[data-value="spot"]`).click();
      await expect(page.locator(".two-grid.trio").first()).toHaveClass(/trio-spot/);
    } else await expect(trio.locator("button").first()).toBeDisabled();
    await expect(page).toHaveURL(/[?&]level=4/);
    await same();
  });

  test("fly sends the tour to a landmark and pilot takes and hands back the camera, live", async ({ page }) => {
    await open(page, "/?debug");
    const same = await watchLoads(page);
    const fly = page.locator('[data-param="fly"]');
    await expect(fly.locator("option")).not.toHaveCount(1, { timeout: READY });
    const lm = await fly.locator("option").nth(2).getAttribute("value");
    await fly.selectOption(lm!);
    await expect(canvas(page)).toHaveAttribute("data-shot", new RegExp(`^${lm}:`), { timeout: READY });
    const pilot = page.locator('[data-param="pilot"]');
    await holdClock(page);
    await pilot.click();
    await expect(pilot).toHaveAttribute("aria-pressed", "true");
    // Set only while a dev pilot flies, so it proves the camera is hand-flown now.
    await page.clock.runFor(1_000);
    await expect(canvas(page)).toHaveAttribute("data-eye", /,/);
    await pilot.click();
    // The hand-back glide plays out on page frames; it ends however slowly they are drawn.
    await runUntil(page, async () => (await pilot.getAttribute("aria-pressed")) === "false");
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
    await afterFrames(page, 20);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
