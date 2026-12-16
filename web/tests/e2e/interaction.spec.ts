import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, READY, test } from "./fixtures";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { afterFrames, stubStatus } from "./helpers/api";

const set = process.env.CONTENT_SET ?? "example";
const dir = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/`, import.meta.url));
const story = storySchema.parse(parse(readFileSync(dir + "story.yaml", "utf8")));
// Only the still Chicago beat takes drags; its fly-by and focus cameras move the camera instead.
const drag = flattenStory(story).find((f) => f.beat.formation === "chicago" && (!f.beat.camera || f.beat.camera === "overview"))!;
const act = drag.act.id;
const beatId = drag.anchor;

const canvas = (page: Page) => page.locator("canvas#particles");
const yaw = async (page: Page) => {
  const v = await canvas(page).getAttribute("data-yaw");
  if (v === null) throw new Error("canvas has no data-yaw");
  return Number(v);
};
const scrolled = (page: Page) => page.evaluate(() => scrollY);

async function openAct(page: Page) {
  await stubStatus(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
  await page.evaluate((i) => scrollTo(0, document.getElementById(i)!.getBoundingClientRect().top + scrollY), beatId);
  await expect(page.locator(`nav.timeline a.act-link[href="#${act}"]`).first()).toHaveAttribute("aria-current", "step");
  await afterFrames(page, 20);
}

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page);
  const at = (p: [number, number]) => [{ x: p[0], y: p[1], id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    const p: [number, number] = [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(p) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  // The director applies the gesture on its next frames.
  await afterFrames(page, 10);
}

test.describe("desktop pointers @both", () => {
  test.skip(({ viewport }) => viewport!.width < 1024, "pointer drag is the desktop path");

  test("dragging rotates the formation", async ({ page }) => {
    await openAct(page);
    const before = await yaw(page);
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width * 0.7, height / 2);
    await page.mouse.down();
    await page.mouse.move(width * 0.7 + 200, height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => yaw(page)).not.toBe(before);
  });

  test("a horizontal touchpad swipe rotates", async ({ page }) => {
    await openAct(page);
    const { width, height } = page.viewportSize()!;
    const before = await yaw(page);
    const y0 = await scrolled(page);
    await page.mouse.move(width * 0.7, height / 2);
    await page.mouse.wheel(120, 0);
    await expect.poll(() => yaw(page)).not.toBe(before);
    expect(await scrolled(page)).toBe(y0);
  });

  test("text stays selectable over the canvas", async ({ page }) => {
    await openAct(page);
    const body = page.locator(`#${beatId} .body`).first();
    const box = (await body.boundingBox())!;
    const before = await yaw(page);
    await page.mouse.move(box.x + 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 8, { steps: 10 });
    await page.mouse.up();
    const picked = await page.evaluate(() => getSelection()!.toString().trim());
    const first = ((await body.textContent()) ?? "").trim().split(/\s+/)[0]!;
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.startsWith(first.slice(0, 2))).toBe(true);
    await afterFrames(page, 10);
    expect(await yaw(page)).toBe(before);
  });
});

test.describe("touch @both", () => {
  test.use({ hasTouch: true });

  test("a vertical touch swipe scrolls and does not rotate", async ({ page }) => {
    await openAct(page);
    const { width, height } = page.viewportSize()!;
    const before = await yaw(page);
    const y0 = await scrolled(page);
    await swipe(page, [width * 0.5, height * 0.8], [width * 0.5, height * 0.3]);
    expect(await scrolled(page)).toBeGreaterThan(y0 + 50);
    expect(await yaw(page)).toBe(before);
  });

  test("a horizontal touch swipe rotates and does not scroll", async ({ page }) => {
    await openAct(page);
    const { width, height } = page.viewportSize()!;
    const before = await yaw(page);
    const y0 = await scrolled(page);
    await swipe(page, [width * 0.55, height * 0.8], [width * 0.9, height * 0.8]);
    await expect.poll(() => yaw(page)).not.toBe(before);
    expect(Math.abs((await scrolled(page)) - y0)).toBeLessThan(5);
  });
});

test.describe("dev page @both", () => {
  const sim = (page: Page) => expect(canvas(page)).toHaveAttribute("data-settled", "1", { timeout: READY });
  const state = (page: Page) =>
    page.evaluate(() => {
      const e = (window as unknown as { __dev: { engine: { readState(): Float32Array; count: number } } }).__dev.engine;
      return Array.from(e.readState().subarray(0, e.count * 4));
    });

  test("hover makes a ripple that never scatters", async ({ page }) => {
    const url = "/dev/particles?f=placeholder&still=1&clock=fixed&size=64";
    await page.goto(url);
    await sim(page);
    const calm = await state(page);
    await page.goto(`${url}&hover=0,0`);
    await sim(page);
    const rippled = await state(page);
    let worst = 0;
    const box = (s: number[]) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < s.length; i += 4) {
        lo = Math.min(lo, s[i]!, s[i + 1]!, s[i + 2]!);
        hi = Math.max(hi, s[i]!, s[i + 1]!, s[i + 2]!);
      }
      return hi - lo;
    };
    for (let i = 0; i < calm.length; i += 4)
      worst = Math.max(worst, Math.hypot(calm[i]! - rippled[i]!, calm[i + 1]! - rippled[i + 1]!, calm[i + 2]! - rippled[i + 2]!));
    expect(worst).toBeLessThanOrEqual(0.6);
    expect(box(rippled)).toBeLessThanOrEqual(box(calm) * 1.05);
  });

  test("no drag on beats whose view disallows it", async ({ page }) => {
    await page.goto("/dev/particles?f=modes&still=1&clock=fixed&size=64");
    await sim(page);
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(520, 300, { steps: 10 });
    await page.mouse.up();
    // A settled still stops its loop; step it so the drag would land if the view allowed it.
    await page.evaluate(() => (window as unknown as { __dev: { run(f: number, dt: number): void } }).__dev.run(10, 1 / 60));
    expect(await yaw(page)).toBe(0);
  });

  test("a camera dim darkens the particles", async ({ page }) => {
    const total = async (url: string) => {
      await page.goto(url);
      await sim(page);
      return page.evaluate(() => {
        const src = document.querySelector<HTMLCanvasElement>("#particles")!;
        const c = document.createElement("canvas");
        c.width = src.width;
        c.height = src.height;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(src, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 4) s += Math.max(0, d[i]! - 8) + Math.max(0, d[i + 1]! - 8) + Math.max(0, d[i + 2]! - 12);
        return s;
      });
    };
    const base = "/dev/particles?f=modes&still=1&clock=fixed&size=64";
    const full = await total(`${base}&camera=plain`);
    const dimmed = await total(`${base}&camera=dimmed`);
    expect(dimmed).toBeLessThan(full * 0.8);
  });
});

test.describe("director hooks @both", () => {
  test("announces each formation build once and reports the camera", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __loads: string[] };
      w.__loads = [];
      addEventListener("formation:load", (e) => w.__loads.push((e as CustomEvent).detail.buildKey));
    });
    await stubStatus(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __loads: string[] }).__loads.length)).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.5));
    await afterFrames(page, 60);
    const loads = await page.evaluate(() => (window as unknown as { __loads: string[] }).__loads);
    expect(new Set(loads).size).toBe(loads.length);

    const withCamera = story.acts.flatMap((a) => a.beats.map((b) => ({ a, b }))).find((x) => x.b.camera);
    if (!withCamera) return;
    await page.evaluate(() => scrollTo(0, 0));
    const beat = page.locator(`article.beat[data-camera="${withCamera.b.camera}"]`).first();
    await beat.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
    await expect(canvas(page)).toHaveAttribute("data-camera", withCamera.b.camera!);
  });
});

test.describe("touch-action @both", () => {
  const touchAction = (page: Page, sel: string) => page.evaluate((q) => getComputedStyle(document.querySelector(q)!).touchAction, sel);

  test("only a draggable beat claims horizontal touch, and pinch-zoom stays", async ({ page }) => {
    await openAct(page);
    await expect(page.locator('article.beat[data-draggable="1"]')).toHaveCount(1);
    expect(await touchAction(page, "main")).toBe("pan-y pinch-zoom");
    // The closing fly-by moves the camera, not a model: the one beat without drag.
    await page.evaluate(() => [...document.querySelectorAll("article.beat")].at(-1)!.scrollIntoView({ behavior: "instant" }));
    await expect(page.locator('article.beat[data-draggable="1"]')).toHaveCount(0);
    expect(await touchAction(page, "main")).toBe("auto");
  });

  test("the pointer-events none canvas carries no touch-action", async ({ page }) => {
    await openAct(page);
    expect(await touchAction(page, "canvas#particles")).toBe("auto");
  });
});
