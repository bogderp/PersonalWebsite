import AxeBuilder from "@axe-core/playwright";
import { expect, installClock, test } from "./fixtures";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { jsResources } from "./helpers/motion";
import { storySchema } from "../../src/content/schemas";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(
  new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url),
);
const yaml = <T>(file: string) => parse(readFileSync(dir + file, "utf8")) as T;

type Titled = { title: string; body: string };
const site = yaml<{
  tagline: string;
  about_long: string;
  pillars: Titled[];
}>("site.yaml");
const agents = yaml<{ stages: Titled[] }>("agents.yaml");
const story = storySchema.parse(yaml("story.yaml"));

const works = readdirSync(dir + "work")
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const front = readFileSync(dir + "work/" + f, "utf8").split(/^---\s*$/m)[1] ?? "";
    const data = parse(front) as { title: string; summary: string; featured: boolean };
    return { id: f.replace(/\.md$/, ""), ...data };
  });

const routes = ["/", "/about", "/agents", ...works.map((w) => `/work/${w.id}`), "/no-such-page"];

// Rendered text has no inline markdown, so compare against the stripped source.
const plain = (md: string) =>
  md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|[*_`])/g, "");

function copyFor(route: string): string[] {
  if (route === "/")
    return story.acts.flatMap((a) => a.beats.flatMap((b) => [b.kicker, b.heading]));
  if (route === "/about")
    return site.about_long
      .split(/\n\s*\n/)
      .map((p) => plain(p).trim().slice(0, 40))
      .filter(Boolean);
  if (route === "/agents") return agents.stages.map((s) => s.body);
  const work = works.find((w) => route === `/work/${w.id}`);
  return work ? [work.summary] : [];
}

test.describe("every route @both", () => {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    for (const r of routes)
      test(`${r} shows its still frames and copy`, async ({ page }) => {
        await page.goto(r);
        for (const f of await page.locator("[data-scene]").all()) {
          await expect(f).toBeVisible();
          await expect(f).toHaveAttribute("data-frame", "final");
        }
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("header.site-header").getByRole("link", { name: "Contact" })).toBeVisible();
        const scope = r === "/" ? page.locator("article.beat") : page;
        for (const text of copyFor(r))
          await expect(scope.getByText(flat(text), { exact: false }).first()).toBeVisible();
      });

    test("/ loads no engine chunk with JS off", async ({ page }) => {
      await page.goto("/");
      await page.waitForLoadState("load");
      expect((await jsResources(page)).filter((p) => /director|engine|lenis|build\.worker/.test(p))).toEqual([]);
      await expect(page.locator("html")).not.toHaveAttribute("data-gl", /.*/);
    });
  });

  // Contract: one external boot module; inline are the head gate, timeline, contact form and say-hello scripts.
  test("/ ships one external module script and loads no engine chunk under reduced motion", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await installClock(page);
    await page.goto("/");
    // Past every boot timer (idle start, warm-up, watchdog): nothing may have asked for the engine.
    await page.clock.runFor(15_000);
    await expect(page.locator("script[src]")).toHaveCount(1);
    expect(await page.locator("script:not([src])").count()).toBeLessThanOrEqual(4);
    const loaded = await jsResources(page);
    expect(loaded.filter((p) => /director|engine|lenis|build\.worker/.test(p))).toEqual([]);
    await expect(page.locator("html")).not.toHaveAttribute("data-gl", /.*/);
    await ctx.close();
  });

  // Inline scripts have no src; the budget step, not this check, bounds them.
  const scriptSrcs = (page: import("@playwright/test").Page) =>
    page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean).sort());

  // /agents is the chat page: its scripts are pinned in agents.spec.
  for (const r of routes.filter((x) => x !== "/" && x !== "/agents"))
    test(`${r} loads no external script`, async ({ page }) => {
      await page.goto(r);
      expect(await scriptSrcs(page)).toEqual([]);
    });

  for (const r of routes)
    test(`${r} has no axe violations`, async ({ page }) => {
      await page.goto(r);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });

  for (const r of routes)
    test(`${r} does not overflow`, async ({ page }) => {
      await page.goto(r);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });
});
