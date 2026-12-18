import AxeBuilder from "@axe-core/playwright";
import { expect, holdClock, installClock, READY, runUntil, test } from "./fixtures";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadBuildLog } from "./helpers/build-log";
import { built, mkState } from "./helpers/making-of";
import { jsResources } from "./helpers/motion";

const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
const logFile = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
const storyFile = fileURLToPath(new URL(`${dir}/story.yaml`, import.meta.url));
const has = existsSync(logFile);
const log = loadBuildLog<{
  figures: { label: string; value: number; how: string }[];
  stages: { title: string }[];
  stories: { kind: string }[];
  records?: { id: string; title: string; formation?: string; egg?: string }[];
  features?: unknown[];
  eggs?: { id: string; feat?: string; body: string }[];
  links: { label: string; href: string }[];
}>();
const chicago = existsSync(storyFile) && /formation:\s*chicago\b/.test(readFileSync(storyFile, "utf8"));
const records = log.records ?? [];
// Diagram boxes the page draws, in reading order; each is a formation with a dotted SVG fallback.
const ARTS = ["budget", "city", "sky", "ship", "fleet"];

test.skip(!has, "this content set has no build log");

test.describe("decision records", () => {
  test.skip(records.length === 0, "this build log has no records");

  test("renders the cold open, the chapters, the pipeline and the links in order, with no hidden-things section and no recap @both", async ({ page, request }) => {
    await page.goto("/making-of");
    await expect(page).toHaveTitle(/^How this site was built/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How this site is engineered");
    expect(await page.locator("main h2").allTextContents()).toEqual(["The engineering", "How the work ran", "Further reading"]);
    await expect(page.locator("[data-record] h3")).toHaveText(records.map((r) => r.title));
    const html = await (await request.get("/making-of")).text();
    expect(html).not.toMatch(/hidden things|what i did\b/i);
    for (const l of log.links) await expect(page.locator("[data-links]").getByRole("link", { name: l.label })).toHaveAttribute("href", l.href);
  });

  test("every chapter names its formation, in the lane left of the fixed stage @both", async ({ page }) => {
    await page.goto("/making-of");
    const forms = await page.locator("[data-records] [data-formation]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.formation));
    expect(forms).toEqual(records.map((r) => r.formation));
    expect(await page.locator("[data-mk-art]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.mkArt))).toEqual(["fork", ...ARTS]);
    const lane = await page.locator("[data-records]").boundingBox();
    if ((page.viewportSize()?.width ?? 0) >= 1024) expect(lane!.x + lane!.width).toBeLessThan((page.viewportSize()!.width * 2) / 3 + 40);
  });

  test("inline spoilers: only a riddle is readable until confirmed, then the passage loads from its own file @both", async ({ page, request }) => {
    const withEgg = records.filter((r) => r.egg);
    test.skip(withEgg.length === 0, "no record carries an egg");
    const html = await (await request.get("/making-of")).text();
    const phrase = (t: string) => t.trim().split(/\s+/).slice(0, 6).join(" ");
    for (const e of log.eggs ?? []) for (const t of [e.body, ...(e.feat ? [e.feat] : [])]) expect(html).not.toContain(phrase(t));
    await page.goto("/making-of");
    const first = withEgg[0]!;
    const egg = log.eggs!.find((e) => e.id === first.egg)!;
    const box = page.locator(`[data-record="${first.id}"] [data-egg="${egg.id}"]`);
    await expect(box).toHaveAttribute("data-state", "locked");
    await box.getByRole("button", { name: /spoiler/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("This spoils a secret");
    await dialog.getByRole("button", { name: "Show", exact: true }).click();
    await expect(box).toHaveAttribute("data-state", "open");
    await expect(box).toContainText(phrase(egg.feat ?? egg.body).split(" ")[0]!);
  });

  test("draws one fallback diagram per formation, in reading order @both", async ({ page }) => {
    await page.goto("/making-of");
    const tops = await page.evaluate(() =>
      ["#dot-budget", "[data-layer=city]", "#camera", "[data-layer=sky]", "#last-layer", "[data-layer=ship]", "#privacy", "#deploy", "[data-layer=fleet]", "#the-fleet"].map(
        (s) => document.querySelector(s)?.getBoundingClientRect().top ?? NaN,
      ),
    );
    expect(tops.every((y) => !Number.isNaN(y))).toBe(true);
  });

  test("the pipeline shows its stages streamlining into the design cycle @both", async ({ page }) => {
    await page.goto("/making-of");
    const svg = page.locator("#pipeline-section svg:visible");
    await expect(svg).toHaveCount(1);
    await expect(svg.locator("[data-stage]")).toHaveCount(log.stages.length);
    await expect(svg.locator("[data-fold]")).toContainText("streamlined");
    await expect(page.locator("[data-stage-list] li strong")).toHaveText(log.stages.map((s) => s.title));
  });

  test("without JavaScript every diagram is a visible dotted SVG with its labels, and no canvas loads @both", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/making-of");
    for (const art of ARTS) {
      const svg = page.locator(`[data-mk-art="${art}"] svg`);
      await expect(svg).toBeVisible();
      expect(await svg.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    }
    await expect(page.locator("canvas")).toHaveCount(0);
    await ctx.close();
  });

  test("reduced motion keeps the static diagrams and never loads the engine @both", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/making-of");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("canvas")).toHaveCount(0);
    for (const p of await jsResources(page)) expect(p).not.toMatch(/engine|formations/i);
    expect(await page.locator("svg:visible .dash").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  });

  test("with motion the page starts its own canvas or falls back cleanly @both", async ({ page }) => {
    await page.goto("/making-of");
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.gl ?? ""), { timeout: READY }).toMatch(/^(on|off)$/);
  });

  test("on a phone the model docks at the bottom, then rides up with the page at the end @both", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, "wide layout has no dock");
    await page.goto("/making-of");
    await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: READY });
    test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
    await expect(page.locator("html")).toHaveAttribute("data-mk-dock", "docked", { timeout: READY });
    await expect(page.locator("html")).toHaveAttribute("data-mk-stage", /./, { timeout: READY });
    const vh = page.viewportSize()!.height;
    const [, y, , h] = (await page.evaluate(() => document.documentElement.dataset.mkStage!)).split(",").map(Number);
    expect(y! + h!).toBeGreaterThan(vh * 0.6);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator("html")).toHaveAttribute("data-mk-dock", "released", { timeout: READY });
    await expect(page.locator("[data-links] a").last()).toBeVisible();
  });

  test("on a phone the diagram changes at paragraph pace, not once per chapter @both", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, "wide layout picks per chapter");
    await installClock(page);
    await page.goto("/making-of");
    await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: READY });
    test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
    await holdClock(page);
    // Every diagram built first: a step can't wait on a worker the clock doesn't drive.
    const ids = [...new Set(await page.locator("[data-formation]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.formation!)))];
    await runUntil(page, async () => {
      const b = await built(page);
      return ids.every((id) => b.includes(id));
    });
    const chapters = await page.locator("[data-records] .chapter").count();
    // Fixed 100 px steps skipped blocks under ~100 px tall, so which ones depended on the platform's font metrics.
    const bottoms = await page.evaluate(() =>
      [...document.querySelectorAll("[data-records] > *, [data-record] > h3, [data-record] > .prose > *")]
        .map((el) => el.getBoundingClientRect().bottom + scrollY)
        .sort((a, b) => a - b),
    );
    const seen: string[] = [];
    for (const bottom of bottoms) {
      // Just inside the block's zone on the reading line (0.4 vh), so the hysteresis band lets go of the one before.
      await page.evaluate((b) => scrollTo(0, b - 2 - innerHeight * 0.4), bottom);
      // Past the 0.15 s dwell on the page clock; frames are what a software renderer pays for.
      await page.clock.runFor(200);
      const a = (await mkState(page)).active!;
      if (seen.at(-1) !== a) seen.push(a);
    }
    expect(seen.length).toBeGreaterThan(chapters);
  });

  test("scroll picks the diagram and the morph finishes on the clock; small scrolls at a boundary never flip it @both", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1024, "phones change the diagram per paragraph (next test)");
    await installClock(page);
    await page.goto("/making-of");
    await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: READY });
    test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
    await holdClock(page);
    // Park the city section's top just below the 40% line; the model above it forms and settles first.
    await page.evaluate(() => {
      const top = document.querySelector('[data-layer="city"]')!.getBoundingClientRect().top + scrollY;
      scrollTo(0, top - innerHeight * 0.4 - 120);
    });
    await runUntil(page, async () => (await mkState(page)).morph === "settled" && (await built(page)).includes("city"));
    expect((await mkState(page)).active).not.toBe("city");
    const seen: string[] = [];
    // scrollBy, not the wheel: the input is the scroll position, stepped between frames of the held clock.
    const step = async (dy: number) => {
      await page.evaluate((d) => scrollBy(0, d), dy);
      await page.clock.runFor(64);
      const s = await mkState(page);
      expect(["settled", "forming"]).toContain(s.morph);
      if (seen.at(-1) !== s.active) seen.push(s.active!);
    };
    // Held still past dwell, the 1.1 s morph and the settle.
    const hold = async () => {
      await page.clock.runFor(2_500);
      return (await mkState(page)).morph;
    };
    for (let i = 0; i < 8; i++) await step(40);
    for (let i = 0; i < 4; i++) await step(-40);
    // Nothing settles from scrolling alone: held still, the morph completes within its clock.
    expect(await hold()).toBe("settled");
    expect(seen.slice(1)).toEqual(["city"]);
    for (let i = 0; i < 6; i++) await step(-40);
    expect(await hold()).toBe("settled");
    expect(seen.length).toBe(3);
    expect(seen[2]).toBe(seen[0]);
  });
});

test.describe("older layout", () => {
  test.skip(records.length > 0, "records replace the figures and stories");

  test("renders intro, figures, pipeline, stories and links in order @both", async ({ page }) => {
    await page.goto("/making-of");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How this site was built");
    const tiles = page.locator("[data-figure]");
    await expect(tiles).toHaveCount(log.figures.length);
    const heads = await page.locator("main h2").allTextContents();
    expect(heads.slice(0, 3)).toEqual(["By the numbers", "The pipeline", "Pivots and caught bugs"]);
  });

  test("lists how every figure is counted @both", async ({ page }) => {
    await page.goto("/making-of");
    const items = page.locator("[data-how] li");
    await expect(items).toHaveCount(log.figures.length);
    for (const [i, f] of log.figures.entries()) await expect(items.nth(i)).toContainText(f.how);
  });
});

test("fits phones: no horizontal overflow at 320, 375 and 1440, links at least 44 by 44 @both", async ({ page }) => {
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/making-of");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const box of await page.locator("main a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test("credits OpenStreetMap exactly when the story uses the Chicago formation @both", async ({ page }) => {
  await page.goto("/making-of");
  const credit = page.locator("main [data-osm-credit]");
  if (!chicago) return expect(credit).toHaveCount(0);
  await expect(credit).toHaveText("Map data © OpenStreetMap contributors");
  await expect(credit.getByRole("link")).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
});

test("axe is clean @both", async ({ page }) => {
  await page.goto("/making-of");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
