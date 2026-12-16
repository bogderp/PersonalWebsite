import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, READY, test, type Page } from "./fixtures";
import { parse } from "yaml";
import { storySchema, type Story } from "../../src/content/schemas";
import { ABOUT_SECTIONS } from "../../src/lib/about";
import { flattenStory } from "../../src/lib/story";
import { beatAt } from "./helpers/beats";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(
  new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url),
);
const yaml = <T>(file: string) => parse(readFileSync(dir + file, "utf8")) as T;
const story: Story = storySchema.parse(yaml("story.yaml"));
const site = yaml<{ name: string }>("site.yaml");
const flat = flattenStory(story);
const acts = story.acts;

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const isPhone = (page: Page) => page.viewportSize()!.width < 768;

// On phones the desktop list is hidden; the same links live in the popover sheet.
async function actLinks(page: Page) {
  if (!isPhone(page)) return page.locator("nav.timeline ol.acts a.act-link");
  await page.locator("nav.timeline button[popovertarget=story-sheet]").click();
  return page.locator("#story-sheet a.act-link");
}

test.describe("story home @both", () => {
  test("renders every act and beat from content, in order", async ({ page }) => {
    // ?layout=one skips the runtime regrouping (two-up grids, phone decks), which moves beats.
    await page.goto("/?layout=one");
    await expect(page.locator("main#story[data-story]")).toHaveCount(1);
    expect(await page.locator("section.act").evaluateAll((e) => e.map((s) => s.id))).toEqual(
      acts.map((a) => a.id),
    );
    // The first beat shares its act's id, so its article carries none (no duplicate ids).
    expect(
      await page
        .locator("article.beat")
        .evaluateAll((e) => e.map((b) => b.id || b.closest("section")!.id)),
    ).toEqual(flat.map((f) => f.anchor));
    expect(
      await page.evaluate(() => {
        const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
        return ids.length - new Set(ids).size;
      }),
    ).toBe(0);
    for (const [i, f] of flat.entries()) {
      const beat = page.locator("article.beat").nth(i);
      await expect(beat.locator(".kicker")).toContainText(f.beat.kicker);
      await expect(beat.locator("h2")).toHaveText(f.beat.heading);
      await expect(beat.locator(".body")).toContainText(norm(f.beat.body).slice(0, 40));
      await expect(beat).toHaveAttribute("data-formation", f.beat.formation);
    }
  });

  test("two-up and deck layouts keep every beat exactly once", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", /on|off/, { timeout: READY });
    const seen = await page
      .locator("article[data-beat]:not([data-group])")
      .evaluateAll((e) => e.map((b) => Number((b as HTMLElement).dataset.beat)).sort((x, y) => x - y));
    expect(seen).toEqual(flat.map((f) => f.index));
  });

  test("the name is the only h1; the LCP is prerendered copy in the first beat", async ({ page }) => {
    const server = await (await page.request.get("/")).text();
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(site.name);
    // The h1 is hidden from frame 1 while the dots write the name (4f6f278), so it can't be the LCP.
    // The copy paints once the director settles: boot done, then two painted frames, at any machine speed.
    await expect(page.locator("html")).toHaveAttribute("data-gl", /on|off/, { timeout: READY });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const lcp = await page.evaluate(
      (html) =>
        new Promise<{ first: boolean; tag: string; prerendered: boolean }>((res) => {
          const seen: { element?: Element }[] = [];
          const po = new PerformanceObserver((l) => seen.push(...(l.getEntries() as unknown as { element?: Element }[])));
          po.observe({ type: "largest-contentful-paint", buffered: true });
          // Buffered entries reach the observer within a frame; a candidate the page later removes reports no element.
          requestAnimationFrame(() => {
            seen.push(...(po.takeRecords() as unknown as { element?: Element }[]));
            const el = seen.findLast((e) => e.element)?.element;
            const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
            const text = norm(el?.textContent);
            const src = norm(new DOMParser().parseFromString(html, "text/html").body.textContent);
            res({
              first: !!el && el.closest("article.beat") === document.querySelector("article.beat"),
              tag: el?.tagName ?? `none of ${seen.length}`,
              prerendered: text.length > 0 && src.includes(text),
            });
          });
        }),
      server,
    );
    expect(lcp.first, lcp.tag).toBe(true);
    expect(lcp.prerendered, "the LCP text is in the server HTML").toBe(true);
  });

  test("the stacked name fits its column", async ({ page }) => {
    await page.goto("/");
    const fit = await page.locator("h1 span").evaluateAll((spans) => {
      const col = spans[0]!.closest(".beat-copy")!.getBoundingClientRect();
      return spans.map((s) => {
        const r = document.createRange();
        r.selectNodeContents(s);
        return r.getBoundingClientRect().right <= col.right + 0.5;
      });
    });
    expect(fit).toEqual([true, true]);
  });

  for (const js of [true, false])
    test.describe(`with JavaScript ${js ? "on" : "off"}`, () => {
      test.use({ javaScriptEnabled: js });

      test("timeline lists every act and beat as plain anchors", async ({ page }) => {
        await page.goto("/");
        const nav = page.getByRole("navigation", { name: "Story" });
        await expect(nav).toHaveCount(1);
        const list = nav.locator("ol.acts");
        expect(await list.locator("a.act-link").evaluateAll((a) => a.map((x) => x.getAttribute("href")))).toEqual(
          acts.map((a) => `#${a.id}`),
        );
        expect(await list.locator("ol.ticks a").evaluateAll((a) => a.map((x) => x.getAttribute("href")))).toEqual(
          flat.map((f) => `#${f.anchor}`),
        );
        const last = (await actLinks(page)).last();
        await last.click();
        const id = acts.at(-1)!.id;
        await expect(page).toHaveURL(new RegExp(`#${id}$`));
        await expect.poll(() => page.locator(`section#${id}`).evaluate((s) => s.getBoundingClientRect().top)).toBeLessThan(
          page.viewportSize()!.height / 2,
        );
      });

      test("the first screen offers Skip the story to /about", async ({ page }) => {
        await page.goto("/");
        const skip = page.locator("a.skip-story");
        await expect(skip).toHaveText("Skip the story →");
        await expect(skip).toHaveAttribute("href", "/about");
        const box = (await skip.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
        await skip.click();
        await expect(page).toHaveURL(/\/about$/);
      });
    });

  test("timeline stays in view while the page scrolls", async ({ page }) => {
    test.skip(isPhone(page), "desktop timeline");
    await page.goto("/");
    await page.evaluate(() => scrollTo(0, 3 * innerHeight));
    const box = (await page.locator("nav.timeline ol.acts").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeLessThan(page.viewportSize()!.height);
  });

  test("timeline scrolls itself when acts overflow the viewport", async ({ page }) => {
    test.skip(acts.length < 12, "needs the 12-act fixture");
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.goto("/");
    const m = await page
      .locator("nav.timeline ol.acts")
      .evaluate((o) => ({ sh: o.scrollHeight, ch: o.clientHeight, y: getComputedStyle(o).overflowY }));
    expect(m.sh).toBeGreaterThan(m.ch);
    expect(["auto", "scroll"]).toContain(m.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("the desktop rail keeps its server geometry after boot", async ({ page, browser, baseURL }) => {
    test.skip(isPhone(page), "desktop timeline");
    const size = { width: 1440, height: 900 };
    const rects = (p: Page) =>
      p.locator("nav.timeline ol.acts").evaluate((o) => [
        o.getBoundingClientRect().top,
        ...[...o.querySelectorAll("li.pair")].map((l) => l.getBoundingClientRect().height),
      ]);
    const bare = await browser.newContext({ javaScriptEnabled: false, viewport: size });
    const raw = await bare.newPage();
    await raw.goto(baseURL! + "/");
    const before = await rects(raw);
    await bare.close();
    await page.setViewportSize(size);
    await page.goto("/");
    // After boot (data-gl settles on or off) and a painted frame, whatever the machine's speed.
    await expect(page.locator("html")).toHaveAttribute("data-gl", /on|off/, { timeout: READY });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await rects(page)).toEqual(before);
  });

  for (const how of ["hover", "focus"] as const)
    test(`a dot's label is visible and hit-testable on ${how}`, async ({ page }) => {
      test.skip(isPhone(page), "desktop timeline");
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      const link = page.locator("nav.timeline ol.acts a.act-link").first();
      if (how === "hover") await link.hover();
      else await link.focus();
      const label = link.locator(".label");
      await expect(label).toHaveCSS("opacity", "1");
      const hit = await label.evaluate((l) => {
        const r = l.getBoundingClientRect();
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { w: r.width, ok: el === l || l.contains(el) };
      });
      expect(hit.w).toBeGreaterThan(20);
      expect(hit.ok).toBe(true);
    });

  test("phones get a rail and a sheet listing the acts", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const rail = page.locator("nav.timeline button[popovertarget=story-sheet]");
    await expect(rail).toBeVisible();
    const box = (await rail.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator("nav.timeline ol.acts")).toBeHidden();
    await expect(page.locator("#story-sheet")).toBeHidden();
    await rail.click();
    await expect(page.locator("#story-sheet")).toBeVisible();
    expect(
      await page.locator("#story-sheet a.act-link").evaluateAll((a) => a.map((x) => x.getAttribute("href"))),
    ).toEqual(acts.map((a) => `#${a.id}`));
  });

  test("the rail is hidden on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator("nav.timeline button[popovertarget]")).toBeHidden();
    await expect(page.locator("nav.timeline ol.acts")).toBeVisible();
  });

  test("each act carries its colour pair", async ({ page }) => {
    await page.goto("/");
    for (const a of acts) {
      const got = await page
        .locator(`section#${a.id}`)
        .evaluate((s) => [getComputedStyle(s).getPropertyValue("--c1").trim(), getComputedStyle(s).getPropertyValue("--c2").trim()]);
      expect(got.map((c) => c.toLowerCase())).toEqual(a.colors.map((c) => c.toLowerCase()));
    }
  });

  test("the accent act's pair drives the page accent", async ({ page }) => {
    await page.goto("/agents");
    const accent = acts.find((a) => a.id === story.accent)!;
    expect(
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--c1"))).trim().toLowerCase(),
    ).toBe(accent.colors[0].toLowerCase());
  });

  test.describe("poster slots", () => {
    // With JS the director hides posters and two-up cells drop theirs, so the markup is checked as served.
    test.use({ javaScriptEnabled: false });
    test("every beat has a poster slot that keeps its box", async ({ page }) => {
      await page.goto("/");
      const posters = page.locator("article.beat figure.poster");
      await expect(posters).toHaveCount(flat.length);
      for (const p of await posters.all()) {
        const box = (await p.boundingBox())!;
        expect(box.height).toBeGreaterThan(50);
        expect(box.width).toBeGreaterThan(50);
      }
      expect(await posters.evaluateAll((p) => p.every((x) => x.getAttribute("data-poster-key")))).toBe(true);
    });
  });

  test.describe("posters, JS off", () => {
    test.use({ javaScriptEnabled: false, colorScheme: "light" });
    test("with JS off every beat shows its poster, even when the browser prefers light", async ({ page }) => {
      await page.goto("/");
      const imgs = page.locator("figure.poster img");
      await expect(imgs).toHaveCount(flat.length);
      for (const img of await imgs.all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.currentSrc)).toMatch(/\.(avif|webp)$/);
        await expect(img).toBeVisible();
        expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1200);
      }
    });
  });

  test("only the first poster is fetched while WebGL is on; the rest wait in templates", async ({ page }) => {
    const posters: string[] = [];
    page.on("request", (r) => r.url().includes("/posters/") && posters.push(r.url()));
    await page.goto("/");
    await page.waitForFunction(() => document.documentElement.dataset.gl === "on", null, { timeout: READY });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await page.locator("figure.poster img").evaluateAll((i) => i.map((x) => x.getAttribute("loading")))).toEqual(["eager"]);
    // Two-up cells drop their posters (the grid shows the model), so count what the page holds.
    expect(await page.locator("figure.poster > template").count()).toBe((await page.locator("figure.poster").count()) - 1);
    expect(posters.length).toBeLessThanOrEqual(1);
  });

  test("posters below the first screen load lazily once WebGL is off", async ({ page }) => {
    await page.route("**/director*.js", (r) => r.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "off", { timeout: READY });
    const modes = await page.locator("figure.poster img").evaluateAll((i) => i.map((x) => x.getAttribute("loading")));
    expect(modes[0]).toBe("eager");
    expect(modes).toHaveLength(flat.length);
    expect(modes.slice(1).every((m) => m === "lazy")).toBe(true);
  });

  test("the ask beat invites to /agents and the contact beat offers a way to write without an address", async ({ page }) => {
    await page.goto("/");
    const withAction = flat.filter((f) => f.beat.action);
    test.skip(withAction.length === 0, "no beat with an action in this set");
    for (const f of withAction) {
      const beat = f.beatIndex === 0 ? page.locator(`section#${f.act.id} article.beat`).first() : page.locator(`article#${f.anchor}`);
      if (f.beat.action === "ask") {
        const cta = beat.locator("a.btn[href='/agents']");
        await expect(cta).toHaveCount(1);
        await expect(beat.locator("p.api-status")).toBeHidden();
        await expect(beat.locator("p.api-status")).toHaveCount(1);
      } else {
        await expect(beat.locator("form#contact[action='/api/contact']")).toHaveCount(1);
        await expect(beat.getByRole("link", { name: "GitHub" })).toBeVisible();
        await expect(beat.getByRole("link", { name: "LinkedIn" })).toBeVisible();
      }
      expect(await beat.locator("a[href^='mailto:']").count()).toBe(0);
      expect(await beat.innerText()).not.toContain("@");
    }
  });

  test("beats with a more-link render it under the body and it resolves", async ({ page, request }) => {
    await page.goto("/");
    for (const f of flat) {
      const more = beatAt(page, f.index).locator("a.more");
      if (!f.beat.more) {
        await expect(more).toHaveCount(0);
        continue;
      }
      await expect(more).toHaveCount(1);
      await expect(more).toHaveAttribute("href", f.beat.more.href);
      await expect(more).toHaveText(f.beat.more.label);
      const { href } = f.beat.more;
      if (href.startsWith("#")) await expect(page.locator(`[id="${href.slice(1)}"]`)).toHaveCount(1);
      else if (href.startsWith("/about#")) expect(ABOUT_SECTIONS).toContain(href.slice(7));
      if (href.startsWith("/")) expect((await request.get(href.split("#")[0]!)).status()).toBe(200);
    }
  });

  test("works with 12 acts and a 6-beat act", async ({ page }) => {
    test.skip(acts.length !== 12, "fixture only");
    await page.goto("/");
    await expect(page.locator("section.act")).toHaveCount(12);
    const counts = await page.locator("section.act").evaluateAll((s) => s.map((x) => x.querySelectorAll("article.beat").length));
    expect(Math.max(...counts)).toBe(6);
  });
});
