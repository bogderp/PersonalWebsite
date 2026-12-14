import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { jsResources } from "./helpers/motion";

const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
const logFile = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
const storyFile = fileURLToPath(new URL(`${dir}/story.yaml`, import.meta.url));
const has = existsSync(logFile);
const log = (has ? parse(readFileSync(logFile, "utf8")) : {}) as {
  figures: { label: string; value: number; how: string }[];
  stages: { title: string }[];
  stories: { kind: string }[];
  records?: { id: string; title: string; options?: { text: string; taken?: boolean }[] }[];
  features?: unknown[];
  eggs?: unknown[];
  links: { label: string; href: string }[];
};
const chicago = existsSync(storyFile) && /formation:\s*chicago\b/.test(readFileSync(storyFile, "utf8"));
const records = log.records ?? [];
// Diagram boxes the page draws, in reading order; each is a formation with a dotted SVG fallback.
const ARTS = ["fork", "budget", "city", "sky", "ship", "fleet"];

test.skip(!has, "this content set has no build log");

test.describe("decision records", () => {
  test.skip(records.length === 0, "this build log has no records");

  test("renders the cold open, the records, the pipeline and the closing sections in order @both", async ({ page }) => {
    await page.goto("/making-of");
    await expect(page).toHaveTitle(/^How this site was built/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Agents typed the code. Every call on this page was mine.");
    expect(await page.locator("main h2").allTextContents()).toEqual([
      "The calls, layer by layer",
      "How the work ran",
      ...(log.features?.length ? ["What is inside the scene"] : []),
      ...(log.eggs?.length ? ["Hidden things"] : []),
      "What I did",
      "Further reading",
    ]);
    await expect(page.locator("[data-record] h3")).toHaveText(records.map((r) => r.title));
    for (const l of log.links) await expect(page.locator("[data-links]").getByRole("link", { name: l.label })).toHaveAttribute("href", l.href);
  });

  test("draws one diagram per layer, in reading order @both", async ({ page }) => {
    await page.goto("/making-of");
    expect(await page.locator("[data-mk-art]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.mkArt))).toEqual(ARTS);
    const tops = await page.evaluate(() =>
      ["[data-mk-art=budget]", "#dot-budget", "#motion", "[data-mk-art=city]", "#camera", "[data-mk-art=sky]", "#sky", "[data-mk-art=ship]", "#privacy", "#deploy", "[data-mk-art=fleet]", "#the-fleet"].map(
        (s) => document.querySelector(s)?.getBoundingClientRect().top ?? NaN,
      ),
    );
    expect(tops.every((y) => !Number.isNaN(y))).toBe(true);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  test("frames options as considered, with the chosen one marked and nothing struck out @both", async ({ page, request }) => {
    const html = await (await request.get("/making-of")).text();
    expect(html).not.toMatch(/retired|turned down|<s>|line-through/i);
    await page.goto("/making-of");
    for (const r of records.filter((x) => x.options?.length)) {
      const card = page.locator(`[data-record="${r.id}"]`);
      await expect(card.locator("dt", { hasText: "Considered" })).toHaveCount(1);
      await expect(card.locator(".options li")).toHaveText(r.options!.map((o) => (o.taken ? `Chosen: ${o.text}` : o.text)));
      expect(await card.locator(".options li").evaluateAll((els) => els.map((e) => getComputedStyle(e).textDecorationLine))).not.toContain("line-through");
    }
  });

  test("the pipeline shows its stages streamlining into the design cycle @both", async ({ page }) => {
    await page.goto("/making-of");
    const svg = page.locator("#pipeline-section svg:visible");
    await expect(svg).toHaveCount(1);
    await expect(svg.locator("[data-stage]")).toHaveCount(log.stages.length);
    await expect(svg.locator("[data-fold]")).toContainText("streamlined");
    await expect(page.locator("[data-stage-list] li h3")).toHaveText(log.stages.map((s) => s.title));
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
    await expect(page.locator('[data-mk-art="ship"] .labels li', { hasText: "staging, only on green" })).toBeVisible();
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
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.gl ?? ""), { timeout: 20_000 }).toMatch(/^(on|off)$/);
  });

  test("scroll picks the diagram and the morph finishes on the clock; small scrolls at a boundary never flip it @both", async ({ page }) => {
    await page.goto("/making-of");
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.gl ?? ""), { timeout: 20_000 }).toMatch(/^(on|off)$/);
    test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
    const state = () => page.evaluate(() => ({ active: document.documentElement.dataset.mkActive, morph: document.documentElement.dataset.mkMorph }));
    // Wait for the city diagram to be built, then park its section's top just below the 40% line.
    await expect.poll(async () => {
      await page.evaluate(() => {
        const top = document.querySelector('[data-layer="city"]')!.getBoundingClientRect().top + scrollY;
        scrollTo(0, top - innerHeight * 0.4 - 120);
      });
      await page.waitForTimeout(1300);
      return (await state()).active;
    }, { timeout: 20_000 }).not.toBe("city");
    expect((await state()).morph).toBe("settled");
    const seen: string[] = [];
    const step = async (dy: number) => {
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(60);
      const s = await state();
      expect(["settled", "forming"]).toContain(s.morph);
      if (seen.at(-1) !== s.active) seen.push(s.active!);
    };
    for (let i = 0; i < 8; i++) await step(40);
    for (let i = 0; i < 4; i++) await step(-40);
    // Nothing settles from scrolling alone: held still, the morph completes within its clock.
    await expect.poll(async () => (await state()).morph, { timeout: 2_000 }).toBe("settled");
    expect(seen.slice(1)).toEqual(["city"]);
    for (let i = 0; i < 6; i++) await step(-40);
    await expect.poll(async () => (await state()).morph, { timeout: 2_000 }).toBe("settled");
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
