import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, holdClock, installClock, type Page, READY, runUntil, test } from "./fixtures";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { afterFrames, stubStatus } from "./helpers/api";
import { beatAt, domIndex } from "./helpers/beats";
import { jsResources } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url));
const story = storySchema.parse(parse(readFileSync(dir + "story.yaml", "utf8")));
const flat = flattenStory(story);
const firstBeat = (id: string) => flat.find((f) => f.act.id === id && f.beatIndex === 0)!.index;
const canvasBeat = (page: Page, id: string) => domIndex(beatAt(page, firstBeat(id)));
const actId = (id: string) => (story.acts.some((a) => a.id === id) ? id : story.acts.at(-1)!.id);

const canvas = (page: Page) => page.locator("canvas#particles");
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
// "on" can land while the first formations still build and upload; jump checks start once the opening beat is up.
async function settled(page: Page) {
  const first = flat[0]!.beat.formation;
  await page.waitForFunction((id) => (window as unknown as { __loaded?: string[] }).__loaded?.includes(id), first, { timeout: READY });
}
const recordLoads = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __loaded: string[] };
    w.__loaded = [];
    addEventListener("formation:load", (e) => w.__loaded.push((e as CustomEvent<{ id: string }>).detail.id));
  });
const isPhone = (page: Page) => page.viewportSize()!.width < 768;

async function actLink(page: Page, id: string) {
  if (!isPhone(page)) return page.locator(`nav.timeline ol.acts a.act-link[href="#${id}"]`);
  await page.locator("nav.timeline button[popovertarget=story-sheet]").click();
  return page.locator(`#story-sheet a.act-link[href="#${id}"]`);
}

test.describe("story director @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
  });

  test("starts after first paint and reports on", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await ready(page);
    await expect(canvas(page)).toHaveAttribute("data-level", /^[0-4]$/);
    const order = await page.evaluate(() => ({
      fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
      engine: Math.min(
        ...performance
          .getEntriesByType("resource")
          .filter((e) => /director/.test(e.name))
          .map((e) => e.startTime),
      ),
    }));
    expect(order.fcp).toBeGreaterThan(0);
    expect(order.engine).toBeGreaterThan(order.fcp);
  });

  test("scrolling to a beat morphs to its formation and marks the timeline", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const id = actId("msu");
    await page.evaluate((i) => scrollTo(0, document.getElementById(i)!.getBoundingClientRect().top + scrollY), id);
    await expect(page.locator(`nav.timeline a.act-link[href="#${id}"]`).first()).toHaveAttribute("aria-current", "step", { timeout: READY });
    await expect(canvas(page)).toHaveAttribute("data-beat", await canvasBeat(page, id), { timeout: READY });
  });

  test("a far timeline jump morphs the dots and cuts to the target instead of scrolling", async ({ page }) => {
    await recordLoads(page);
    await installClock(page);
    await page.goto("/");
    await ready(page);
    await settled(page);
    await holdClock(page);
    const id = story.acts.at(-1)!.id;
    const link = await actLink(page, id);
    // Every frame's scrollY and canvas jump state from the click until the jump lands, recorded in the page.
    await page.evaluate(() => {
      const w = window as unknown as { __rec: { y: number; jump: string }[]; __on: boolean };
      const c = document.querySelector<HTMLElement>("canvas#particles")!;
      w.__rec = [];
      w.__on = true;
      const f = () => {
        w.__rec.push({ y: Math.round(scrollY), jump: c.dataset.jump ?? "" });
        if (w.__on) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    const start = await page.evaluate(() => Math.round(scrollY));
    await link.click();
    // The jump plays on the page clock at 60 fps whatever the machine; the target's build is real async work.
    await runUntil(
      page,
      async () =>
        (await page.locator(`section#${id}`).evaluate((s) => Math.abs(s.getBoundingClientRect().top))) <= 2 &&
        (await canvas(page).getAttribute("data-jump")) === "",
      50,
    );
    const rec = await page.evaluate(() => {
      const w = window as unknown as { __rec: { y: number; jump: string }[]; __on: boolean };
      w.__on = false;
      return w.__rec;
    });
    const end = rec.at(-1)!.y;
    expect(end).toBeGreaterThan(start);
    // A far jump never flicks the formations in between past: scrollY goes straight from start to the target.
    const between = rec.filter((r) => r.y > start && r.y < end);
    expect(between.length, `scrollY per frame: ${rec.map((r) => r.y).join(",")}`).toBe(0);
    // The dots morph from the beat left to the target over several frames.
    const morph = new Set(rec.map((r) => r.jump.match(/:(\d\.\d+)$/)?.[1]).filter(Boolean));
    expect(morph.size, `jump states: ${[...new Set(rec.map((r) => r.jump))].join(" ")}`).toBeGreaterThan(3);
    // The copy reveals in afterwards.
    await expect(page.locator(`section#${id} .beat-copy`).first()).toBeVisible();
    await runUntil(page, async () => !/line|type/.test((await page.locator("html").getAttribute("data-reveal")) ?? ""));
  });

  test("a deep link starts on that beat", async ({ page }) => {
    const id = actId("chicago");
    await page.goto(`/#${id}`);
    await ready(page);
    await expect(canvas(page)).toHaveAttribute("data-beat", await canvasBeat(page, id), { timeout: READY });
    await expect(page.locator(`nav.timeline a.act-link[href="#${id}"]`).first()).toHaveAttribute("aria-current", "step", { timeout: READY });
  });

  test("posters stay hidden while pending and show when the engine fails", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (e) => errors.push(e));
    await page.route("**/director*.js", (r) => r.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "off", { timeout: READY });
    for (const p of await page.locator("figure.poster").all()) await expect(p).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a stalled engine gives up after 8 s", async ({ page }) => {
    // The shared helper stretches the watchdog; this test is the one that proves the real 8 s.
    await page.addInitScript(() => delete (window as unknown as { __e2e?: object }).__e2e);
    const asked = new Promise<void>((r) => page.route("**/director*.js", () => r()));
    await installClock(page);
    await page.goto("/");
    await asked;
    await holdClock(page);
    await page.clock.runFor(1_500);
    await expect(page.locator("html")).toHaveAttribute("data-gl", "pending");
    await expect(page.locator("figure.poster").first()).toBeHidden();
    // idle start (up to 2 s) + 1 s warm-up + 8 s watchdog, on the page's clock
    await page.clock.runFor(11_000);
    await expect(page.locator("html")).toHaveAttribute("data-gl", "off");
    await expect(page.locator("figure.poster").first()).toBeVisible();
  });

  test("reduced motion loads no engine and shows posters", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await installClock(page);
    await page.goto("/");
    // Past every boot timer (idle start, warm-up, watchdog): nothing may have asked for the engine.
    await page.clock.runFor(15_000);
    const js = await jsResources(page);
    expect(js.filter((p) => /director|engine|lenis|build\.worker/.test(p))).toEqual([]);
    await expect(canvas(page)).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-gl", /.*/);
    await expect(page.locator("figure.poster").first()).toBeVisible();
    await ctx.close();
  });

  test("switching reduced motion on mid-session stops the engine", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator("html")).toHaveAttribute("data-gl", "off", { timeout: READY });
    await expect(canvas(page)).toHaveCount(0);
    await expect(page.locator("figure.poster").first()).toBeVisible();
  });

  test("reduced motion turned on while the engine chunk loads never starts it", async ({ page }) => {
    let release!: () => void;
    let held!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const asked = new Promise<void>((r) => (held = r));
    await page.route(/(director|engine)[^/]*\.js(\?.*)?$/, async (route) => {
      held();
      await gate;
      await route.continue();
    });
    await installClock(page);
    await page.goto("/");
    await asked;
    await page.emulateMedia({ reducedMotion: "reduce" });
    const loaded = page.waitForResponse(/(director|engine)[^/]*\.js(\?.*)?$/);
    release();
    await loaded;
    // The chunk has run its start; past every boot timer the story must still be off.
    await page.clock.runFor(15_000);
    await expect(page.locator("html")).not.toHaveAttribute("data-gl", "on");
    await expect(canvas(page)).toHaveCount(0);
  });

  test("a timeline jump moves focus to the target", async ({ page }) => {
    await recordLoads(page);
    await page.goto("/");
    await ready(page);
    await settled(page);
    const id = story.acts.at(-1)!.id;
    await (await actLink(page, id)).click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id), { timeout: READY }).toBe(id);
  });

  test("keyboard focus in a far beat stays visible", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const link = page.locator("article.beat a").last();
    await link.focus();
    await expect
      .poll(
        () =>
          link.evaluate((a) => {
            const r = a.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight;
          }),
      )
      .toBe(true);
  });

  test("resizing across 768 moves the formation and keeps the copy readable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await ready(page);
    await expect(canvas(page)).toHaveAttribute("data-layout", "desktop", { timeout: READY });
    for (const [w, layout] of [[767, "mobile"], [1024, "desktop"]] as const) {
      await page.setViewportSize({ width: w, height: 900 });
      await expect(canvas(page)).toHaveAttribute("data-layout", layout, { timeout: READY });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });

  test("the ask beat shows the API status", async ({ page }) => {
    const ask = flat.find((f) => f.beat.action === "ask");
    test.skip(!ask, "no ask beat in this set");
    const goto = async () => {
      await page.goto("/");
      await ready(page);
      await page.evaluate(
        (i) => scrollTo(0, document.querySelector(`article[data-beat="${i}"]:not([data-group])`)!.getBoundingClientRect().top + scrollY),
        ask!.index,
      );
    };
    await goto();
    await expect(page.locator("p.api-status")).toContainText("available", { timeout: READY });
    await page.unroute("**/api/status");
    await page.route("**/api/status", (r) => r.abort());
    await goto();
    await expect(page.locator("p.api-status")).toContainText("offline", { timeout: READY });
  });

  test("setPalette and setDispersion change the frame without reloading", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (e) => errors.push(e));
    await page.goto("/");
    await ready(page);
    await page.evaluate(() => {
      const api = (window as unknown as { __particles: { setDispersion(i: string): void; setPalette(i: string): void } }).__particles;
      api.setDispersion("scatter");
      api.setDispersion("flow");
      api.setPalette("night");
      api.setPalette("story");
    });
    await afterFrames(page, 10);
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on");
    expect(errors).toEqual([]);
  });

  test("phones close the story sheet when a link is tapped and the jump lands", async ({ page }) => {
    test.skip(!isPhone(page), "phone sheet");
    await recordLoads(page);
    await page.goto("/");
    await ready(page);
    await settled(page);
    const id = story.acts.at(-1)!.id;
    await (await actLink(page, id)).click();
    await expect(page.locator("#story-sheet")).toBeHidden();
    await expect
      .poll(() => page.locator(`section#${id}`).evaluate((s) => Math.abs(s.getBoundingClientRect().top)), { timeout: READY })
      .toBeLessThanOrEqual(2);
  });

  test("the outgoing model keeps its spin when the next beat's transition starts", async ({ page }) => {
    const SPINNERS = ["helix", "network", "music", "snowboard"];
    const at = flat.findIndex((f, k) => SPINNERS.includes(f.beat.formation) && flat[k + 1]?.beat.formation !== f.beat.formation);
    test.skip(at < 0, "no spinning beat with a different successor");
    await recordLoads(page);
    await page.goto("/");
    await ready(page);
    await settled(page);
    const here = await domIndex(beatAt(page, at));
    const to = (b: ReturnType<typeof beatAt>) => b.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
    await to(beatAt(page, at));
    await expect(canvas(page)).toHaveAttribute("data-beat", here);
    const turn = (i: number) => page.evaluate((n) => (window as unknown as { __particles: { turnOf(i: number): number } }).__particles.turnOf(n), i);
    await expect.poll(() => turn(Number(here)), { timeout: READY }).toBeGreaterThan(0.4);
    const before = await turn(Number(here));
    const dy = await beatAt(page, at + 1).evaluate((el) => el.getBoundingClientRect().top);
    // A quick scroll leaves the style playing the old beat; it must not snap back to zero meanwhile.
    const seen = await page.evaluate(
      ([n, dy]) =>
        new Promise<number[]>((done) => {
          const api = (window as unknown as { __particles: { turnOf(i: number): number } }).__particles;
          const out: number[] = [];
          let f = 0;
          const tick = () => {
            f++;
            if (f > 5 && f < 16) scrollBy(0, dy / 10);
            if (f >= 16) out.push(api.turnOf(n));
            if (f < 45) requestAnimationFrame(tick);
            else done(out);
          };
          requestAnimationFrame(tick);
        }),
      [Number(here), dy] as const,
    );
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(before - 1e-3);
  });
});
