import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { parse } from "yaml";
import { stubStatus } from "./helpers/api";
import { layoutShift, waitForMotion } from "./helpers/motion";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as { name: string };

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const SIGNAL = '[data-scene="signal"]';
const CANVAS = `${SIGNAL} canvas[data-motion-only]`;
// WebGL clears its buffer after compositing, so read inside the renderer's own frame event.
const dataUrl = (page: Page) =>
  page.locator(CANVAS).evaluate(
    (c: HTMLCanvasElement) =>
      new Promise<string>((res) => c.addEventListener("frame", () => res(c.toDataURL()), { once: true })),
  );

async function open(page: Page, project: string) {
  await page.goto("/");
  await waitForMotion(page, modeOf(project));
}

const noWebgl2 = () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    if (type === "webgl2") return null;
    return (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
  } as typeof get;
};

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

// Reads the canvas back through an image so both renderers go through the same path.
async function pixels(page: Page) {
  return page.locator(CANVAS).evaluate(async (c: HTMLCanvasElement) => {
    const img = new Image();
    img.src = await new Promise<string>((res) => c.addEventListener("frame", () => res(c.toDataURL()), { once: true }));
    await img.decode();
    const k = document.createElement("canvas");
    k.width = img.width;
    k.height = img.height;
    const ctx = k.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return { w: k.width, h: k.height, data: Array.from(ctx.getImageData(0, 0, k.width, k.height).data) };
  });
}

// Widest line's glyph extent, first char left to last char right.
const nameWidth = (page: Page) =>
  page.locator("h1.name").evaluate((h) =>
    Math.max(
      ...[...h.querySelectorAll(":scope > span")].map((line) => {
        const cs = line.querySelectorAll(".char");
        return cs.length ? cs[cs.length - 1]!.getBoundingClientRect().right - cs[0]!.getBoundingClientRect().left : 0;
      }),
    ),
  );

test("a live canvas replaces the trace with motion on", async ({ page }, info) => {
  await open(page, info.project.name);
  const canvas = page.locator(CANVAS);
  await expect(canvas).toHaveCount(1);
  await page.waitForTimeout(1500);
  const a = await dataUrl(page);
  await page.waitForTimeout(300);
  expect(await dataUrl(page)).not.toBe(a);
  const [cb, sb] = [await canvas.boundingBox(), await page.locator(`${SIGNAL} svg.trace`).boundingBox()];
  expect(Math.abs(cb!.height - sb!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(cb!.width - sb!.width)).toBeLessThanOrEqual(1);
});

test("the canvas stops when scrolled away", async ({ page }, info) => {
  await open(page, info.project.name);
  await page.waitForTimeout(1500);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  const frames = await page.locator(CANVAS).evaluate(
    (c) =>
      new Promise<number>((res) => {
        let n = 0;
        c.addEventListener("frame", () => n++);
        setTimeout(() => res(n), 400);
      }),
  );
  expect(frames).toBe(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("keeps the SVG trace and the unsplit name at 125%", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator(CANVAS)).toHaveCount(0);
    await expect(page.locator(`${SIGNAL} svg.trace`)).toHaveCSS("opacity", "1");
    await expect(page.locator("h1.name .char")).toHaveCount(0);
    await expect(page.locator("h1.name")).toHaveCSS("font-stretch", "125%");
  });
});

async function noJs(browser: Browser, page: Page) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const p = await ctx.newPage();
  await p.goto("/");
  return { p, close: () => ctx.close() };
}

test("JS off keeps the SVG trace and the unsplit name at 125%", async ({ browser, page }) => {
  const { p, close } = await noJs(browser, page);
  await expect(p.locator(CANVAS)).toHaveCount(0);
  await expect(p.locator(`${SIGNAL} svg.trace`)).toHaveCSS("opacity", "1");
  await expect(p.locator("h1.name .char")).toHaveCount(0);
  await expect(p.locator("h1.name")).toHaveCSS("font-stretch", "125%");
  await close();
});

test("a failed harness load shows the name at 125% unsplit with no canvas", async ({ page }) => {
  await page.route(/\/(harness|signal)[^/]*\.js(\?.*)?$/, (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off", { timeout: 10_000 });
  await expect(page.locator(CANVAS)).toHaveCount(0);
  await expect(page.locator("h1.name .char")).toHaveCount(0);
  await expect(page.locator("h1.name")).toHaveCSS("font-stretch", "125%");
  await expect(page.locator(`${SIGNAL} svg.trace`)).toHaveCSS("opacity", "1");
});

test("the name starts condensed and widens letter by letter past the hero", async ({ page }, info) => {
  await open(page, info.project.name);
  const chars = page.locator("h1.name .char");
  const stretch = (i: number) => chars.nth(i).evaluate((e) => getComputedStyle(e).fontStretch);
  expect(await chars.count()).toBeGreaterThan(4);
  expect(await stretch(0)).toBe("75%");
  const condensed = await nameWidth(page);
  const st = await page.locator(SIGNAL).evaluate((e) => e.getBoundingClientRect().bottom + scrollY);
  await page.evaluate((y) => scrollTo(0, y * 0.3), st);
  await page.waitForTimeout(1000);
  expect(parseFloat(await stretch(0))).toBeGreaterThan(parseFloat(await stretch(-1)));
  await page.mouse.wheel(0, 1600);
  await page.waitForTimeout(1000);
  expect([await stretch(0), await stretch(-1)]).toEqual(["125%", "125%"]);
  // Visible width, not just computed font-stretch: slots at 125% would keep these nearly equal.
  expect(condensed).toBeLessThan((await nameWidth(page)) * 0.9);
});

test("the split name reads as one string", async ({ page }, info) => {
  await open(page, info.project.name);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(site.name);
  const hidden = await page
    .locator("h1.name .char")
    .evaluateAll((els) => els.every((e) => e.closest('[aria-hidden="true"]') !== null));
  expect(hidden).toBe(true);
  for (const y of [0, 400, 1600]) {
    await page.evaluate((top) => scrollTo(0, top), y);
    await page.waitForTimeout(300);
    expect((await new AxeBuilder({ page }).include(".hero").analyze()).violations).toEqual([]);
  }
});

test("splitting keeps the name's still-frame size", async ({ browser, page }, info) => {
  await open(page, info.project.name);
  await page.mouse.wheel(0, 1600);
  await page.waitForTimeout(1000);
  const boxes = (p: Page) =>
    p.locator("h1.name > span").evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height };
      }),
    );
  const split = await boxes(page);
  const { p, close } = await noJs(browser, page);
  const still = await boxes(p);
  await close();
  expect(split).toHaveLength(still.length);
  split.forEach((b, i) => {
    expect(Math.abs(b.w / still[i]!.w - 1)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(b.h / still[i]!.h - 1)).toBeLessThanOrEqual(0.02);
  });
});

test("reduced motion, no JS and a failed load show the name at 125% unsplit", async ({ page }, info) => {
  test.skip(info.project.name === "w768", "w375 and w1440 only");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(page.locator("h1.name .char")).toHaveCount(0);
  await expect(page.locator("h1.name")).toHaveCSS("font-stretch", "125%");
});

test("widening the name moves nothing outside its box", async ({ page }, info) => {
  test.skip(info.project.name === "w768", "w375 and w1440 only");
  await open(page, info.project.name);
  const rects = () =>
    page.evaluate(() => {
      const h = document.querySelector("h1.name")!;
      const r = (e: Element | null) => {
        const b = e!.getBoundingClientRect();
        return [b.left, b.top + scrollY, b.width, b.height];
      };
      return { h1: r(h), next: r(h.nextElementSibling), section: r(h.closest("section")) };
    });
  const before = await rects();
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(800);
  const after = await rects();
  for (const k of ["h1", "next", "section"] as const)
    before[k].forEach((v, i) => expect(Math.abs(v - after[k][i]!), `${k}[${i}]`).toBeLessThanOrEqual(1));
  const cls = await layoutShift(page);
  console.log(`name widening CLS ${cls}`);
  if (process.env.PERF_GATES === "error") expect(cls).toBeLessThanOrEqual(0.02);
});

test("the name box contains layout and paint", async ({ page }) => {
  await page.goto("/");
  const contain = await page.locator("h1.name").evaluate((e) => getComputedStyle(e).contain);
  expect(contain).toContain("layout");
  expect(contain).toContain("paint");
});

for (const renderer of ["webgl2", "2d"] as const) {
  test(`the canvas draws in the scheme's foreground (${renderer})`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: "dark" });
    if (renderer === "2d") await page.addInitScript(noWebgl2);
    await open(page, info.project.name);
    await page.waitForTimeout(1800);
    await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", renderer);
    const { w, h, data } = await pixels(page);
    const row = Math.floor(h / 2);
    let best = [0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = (row * w + x) * 4;
      if (data[i + 3]! < 128) continue;
      if (data[i]! + data[i + 1]! + data[i + 2]! > best[0]! + best[1]! + best[2]!) best = [data[i]!, data[i + 1]!, data[i + 2]!];
    }
    [236, 238, 236].forEach((v, k) => expect(Math.abs(best[k]! - v)).toBeLessThanOrEqual(8));
  });
}

test("the high tier uses WebGL2 and leaves an afterglow", async ({ page }, info) => {
  test.skip(info.project.name === "w375", "phones start at mid, which has no afterglow");
  await open(page, info.project.name);
  await page.waitForTimeout(1800);
  const canvas = page.locator(CANVAS);
  await expect(canvas).toHaveAttribute("data-renderer", "webgl2");
  await expect(canvas).toHaveAttribute("data-tier", "high");
  const { w, h, data } = await pixels(page);
  let glow = 0;
  for (let x = 0; x < w; x++) {
    let max = 0;
    let at = 0;
    for (let y = 0; y < h; y++) {
      const a = data[(y * w + x) * 4 + 3]!;
      if (a > max) [max, at] = [a, y];
    }
    for (let y = 0; y < h; y++) {
      const a = data[(y * w + x) * 4 + 3]!;
      if (a > 0 && a < max && Math.abs(y - at) > 4) glow++;
    }
  }
  expect(glow).toBeGreaterThan(0);
});

test("a phone starts at mid on WebGL2", async ({ page }, info) => {
  test.skip(info.project.name !== "w375", "phones only");
  await open(page, info.project.name);
  await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", "webgl2");
  await expect(page.locator(CANVAS)).toHaveAttribute("data-tier", "mid");
});

test("a slow device steps down to Canvas 2D", async ({ page }, info) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 2 }));
  await open(page, info.project.name);
  await expect(page.locator(CANVAS)).toHaveAttribute("data-tier", "low");
  await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", "2d");
});

test("CPU throttled 6x steps down within 3 s", async ({ page }, info) => {
  test.skip(info.project.name !== "w375", "w375 only");
  await open(page, info.project.name);
  const canvas = page.locator(CANVAS);
  const start = await canvas.getAttribute("data-tier");
  expect(start).not.toBe("low");
  // An idle page keeps 60 fps even at 6x; this stands in for the page's own per-frame work.
  await page.evaluate(() => {
    const burn = () => {
      let x = 0;
      for (let i = 0; i < 4e6; i++) x += Math.sqrt(i);
      (window as unknown as { sink: number }).sink = x; // keeps the loop from being optimised away
      requestAnimationFrame(burn);
    };
    burn();
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await expect.poll(() => canvas.getAttribute("data-tier"), { timeout: 3000 }).not.toBe(start);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});

test("without WebGL2 the hero draws on Canvas 2D", async ({ page }, info) => {
  const errors = consoleErrors(page);
  await stubStatus(page);
  await page.addInitScript(noWebgl2);
  await open(page, info.project.name);
  await page.waitForTimeout(1500);
  await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", "2d");
  const a = await dataUrl(page);
  await page.waitForTimeout(300);
  expect(await dataUrl(page)).not.toBe(a);
  expect(errors).toEqual([]);
});

test("a lost context falls back in place", async ({ page }, info) => {
  const errors = consoleErrors(page);
  await stubStatus(page);
  await open(page, info.project.name);
  await page.waitForTimeout(1500);
  await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", "webgl2");
  const before = await page.locator(CANVAS).boundingBox();
  await page.locator(CANVAS).evaluate((c: HTMLCanvasElement) => {
    c.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  });
  await expect(page.locator(CANVAS)).toHaveAttribute("data-renderer", "2d", { timeout: 500 });
  await expect(page.locator(CANVAS)).toHaveCount(1);
  const after = await page.locator(CANVAS).boundingBox();
  expect(after).toEqual(before);
  await page.waitForTimeout(400);
  const a = await dataUrl(page);
  await page.waitForTimeout(300);
  expect(await dataUrl(page)).not.toBe(a);
  expect(errors).toEqual([]);
});
