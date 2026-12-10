import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { jsResources } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const file = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/agents.yaml`, import.meta.url));
const agents = parse(readFileSync(file, "utf8")) as {
  title: string;
  intro: string;
  guardrail: string;
  stages: { title: string; body: string }[];
  practices: { title: string; body: string }[];
  result?: string;
};
const flat = (s: string) => s.trim().replace(/\s+/g, " ");

const askFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask.yaml`, import.meta.url));
const ask = (parse(readFileSync(askFile, "utf8")) ?? []) as { question: string; answer: string }[];

test("keeps the intro, guardrail, stages, graph and ask in order", async ({ page }) => {
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(agents.title);
  await expect(page.getByText(flat(agents.intro))).toBeVisible();
  const sels = ["[data-intro]", "[data-guardrail]", "[data-stages]", ...(ask.length > 0 ? ["#ask-section"] : [])];
  const ys = await page.evaluate((all) => {
    const graph = [...document.querySelectorAll("[data-agent-graph]")].find((g) => g.getBoundingClientRect().height > 0);
    const top = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? NaN;
    const list = [...all.slice(0, 3).map(top), graph ? graph.getBoundingClientRect().top : NaN];
    return all.length > 3 ? [...list, top(all[3]!)] : list;
  }, sels);
  expect(ys.every((y) => !Number.isNaN(y))).toBe(true);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  await expect(page.locator("[data-guardrail]")).toHaveText(flat(agents.guardrail));
});

test("graph is a static SVG in the accent colours", async ({ page }) => {
  await page.goto("/agents");
  const graph = page.locator("[data-agent-graph]");
  await expect(graph).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator("[data-animate]")).toHaveCount(0);
  const src = await graph.evaluate((el) => el.outerHTML);
  expect(src).toMatch(/var\(--c1\)/);
  expect(src).toMatch(/var\(--c2\)/);
});

test("lists every stage title and body", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator("[data-stages] > li");
  await expect(items).toHaveCount(agents.stages.length);
  for (const [i, s] of agents.stages.entries()) {
    await expect(items.nth(i)).toContainText(s.title);
    await expect(items.nth(i)).toContainText(flat(s.body));
  }
});

test("every practice is listed", async ({ page }) => {
  await page.goto("/agents");
  const dts = page.locator("main dl dt");
  await expect(dts).toHaveCount(agents.practices.length);
  for (const [i, p] of agents.practices.entries()) {
    await expect(dts.nth(i)).toHaveText(p.title);
    await expect(page.locator("main dl dd").nth(i)).toHaveText(flat(p.body));
  }
});

test("shows the suggested questions when the set has any", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator("#ask-section details");
  await expect(items).toHaveCount(ask.length);
  for (const [i, q] of ask.entries()) {
    await expect(items.nth(i).locator("summary")).toHaveText(q.question);
    await expect(items.nth(i)).toContainText(flat(q.answer));
  }
});

test("loads no JavaScript", async ({ page }) => {
  await page.goto("/agents");
  await page.waitForLoadState("networkidle");
  expect(await jsResources(page)).toEqual([]);
  expect(await page.locator("main script").count()).toBe(0);
});

test("result shows only when the content has one", async ({ page }) => {
  await page.goto("/agents");
  const result = page.locator("[data-result]");
  if (agents.result) {
    await expect(result).toHaveText(flat(agents.result));
  } else {
    await expect(result).toHaveCount(0);
  }
});

test("title tag names the site", async ({ page }) => {
  await page.goto("/agents");
  await expect(page).toHaveTitle(new RegExp(`^${agents.title}, `));
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/agents");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("no horizontal overflow", async ({ page }) => {
  await page.goto("/agents");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("question summaries are 44px tall targets", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/agents");
  for (const box of await page.locator("#ask-section summary").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
    expect(box).toBeGreaterThanOrEqual(44);
  }
});

test("graph fits and stays readable at 375", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/agents");
  const box = await page.locator("[data-agent-graph]").boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(240);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
});

test("no duplicate ids", async ({ page }) => {
  await page.goto("/agents");
  const dupes = await page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  });
  expect(dupes).toEqual([]);
});

test("question summaries show an expand cue that changes when open", async ({ page }) => {
  test.skip(ask.length === 0, "no ask entries in this set");
  await page.goto("/agents");
  const summary = page.locator("#ask-section summary").first();
  const cue = () =>
    summary.evaluate((el) => {
      const cs = getComputedStyle(el, "::after");
      return { content: cs.content, transform: cs.transform, width: parseFloat(cs.width), height: parseFloat(cs.height) };
    });
  const closed = await cue();
  expect(closed.content).not.toBe("none");
  expect(closed.content).not.toBe("normal");
  expect(closed.width).toBeGreaterThan(0);
  expect(closed.height).toBeGreaterThan(0);
  await summary.click();
  await expect.poll(async () => (await cue()).transform).not.toBe(closed.transform);
  expect(await cue()).not.toEqual(closed);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`expand cue contrasts with the ground in ${colorScheme} mode`, async ({ page }) => {
    test.skip(ask.length === 0, "no ask entries in this set");
    await page.emulateMedia({ colorScheme });
    await page.goto("/agents");
    const { content, color, bg } = await page.locator("#ask-section summary").first().evaluate((el) => ({
      content: getComputedStyle(el, "::after").content,
      color: getComputedStyle(el, "::after").borderRightColor,
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    expect(content).not.toBe("none");
    expect(color).not.toBe(bg);
    expect(color).not.toBe("rgba(0, 0, 0, 0)");
  });
}

test("ends with a link to /making-of when the set has a build log", async ({ page }) => {
  const hasLog = existsSync(fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/build-log.yaml`, import.meta.url)));
  await page.goto("/agents");
  const line = page.locator("[data-making-of]");
  if (!hasLog) return expect(line).toHaveCount(0);
  await expect(line.getByRole("link", { name: "See how this site was built" })).toHaveAttribute("href", "/making-of");
  const last = await page.locator("main").evaluate((m) => m.lastElementChild?.hasAttribute("data-making-of"));
  expect(last).toBe(true);
});
