import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { morphAfter } from "./helpers/motion";

// The fixed model's motion on a real GPU: the text scrolls, the model morphs on its own clock (owner).
const KEY: Record<string, string> = { "dot-budget": "budget", "dot-budget-full": "budget" };
const keyOf = (f: string) => KEY[f] ?? f;
const LAYER_7 = '[data-formation="ship"], [data-layer="ship"]';

const state = (page: Page) =>
  page.evaluate(() => ({ active: document.documentElement.dataset.mkActive, morph: document.documentElement.dataset.mkMorph }));

/** Share of the model's box lit by dots; the faint field alone stays well under the floor. */
async function lit(page: Page): Promise<number> {
  const box = await page.evaluate(() => {
    const s = document.documentElement.dataset.mkStage?.split(",").map(Number);
    if (s) return { x: s[0]!, y: s[1]!, width: s[2]!, height: s[3]! };
    // Before the fixed stage, the model sat in the box the page showed the diagram in.
    const r = document.querySelector('[data-layer="ship"] [data-mk-art]')!.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const clip = { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.max(1, box.width), height: Math.max(1, Math.min(box.height, 900 - Math.max(0, box.y))) };
  // Only the canvas: the copy may run over the model on phones.
  await page.evaluate(() => (document.body.style.visibility = "hidden"));
  const shot = await page.screenshot({ clip });
  await page.evaluate(() => (document.body.style.visibility = ""));
  const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
  let on = 0;
  for (let i = 0; i < data.length; i += info.channels) if (data[i]! + data[i + 1]! + data[i + 2]! > 240) on++;
  return on / (info.width * info.height);
}

async function ready(page: Page) {
  await page.goto("/making-of");
  // A log without records renders no art, so the engine never boots and data-gl stays unset.
  test.skip((await page.locator("[data-mk-art]").count()) === 0, "this build log has no records");
  test.skip((await page.locator(LAYER_7).count()) === 0, "this build log has no Layer 7");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.gl ?? ""), { timeout: 20_000 }).toMatch(/^(on|off)$/);
  test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
  // The intro forms the first model over 2.6 s, then its springs settle; a cold software GPU stalls the first frames.
  await expect.poll(async () => (await state(page)).morph, { timeout: 20_000 }).toBe("settled");
  await page.mouse.move(10, 450);
}

test.describe("making-of motion", () => {
  test.skip(({ browserName }) => browserName !== "chromium");

  test("jump-scrolled to Layer 7, the model shows the ship with its dots drawn @real", async ({ page }) => {
    await ready(page);
    // Layer 7 starts just under the 40% reading line, so the chapter above has left it: Layer 7 is what's read.
    await page.locator(LAYER_7).first().evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.42));
    // Past the dwell, the 1.1 s morph and its settle.
    expect(await morphAfter(page, 2_500)).toBe("settled");
    expect(await lit(page), "dots drawn where Layer 7 is shown").toBeGreaterThan(0.01);
    expect((await state(page)).active).toBe("ship");
  });

  test("40 px reading steps down and back up: each section's model settles while it is read, never held half-formed @real", async ({ page }) => {
    test.setTimeout(480_000);
    await ready(page);
    const end = await page.evaluate(() => {
      const last = [...document.querySelectorAll<HTMLElement>("main [data-formation]")].at(-1)!;
      return Math.min(last.getBoundingClientRect().bottom + scrollY - innerHeight * 0.5, document.documentElement.scrollHeight - innerHeight - 1);
    });
    const seen = new Set<string>();
    const all = new Set((await page.locator("main [data-formation]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.formation!))).map(keyOf));
    // At rest, the model must be one the reader can see the text for, fully formed and drawn.
    const rest = async () => {
      const morph = await morphAfter(page, 1_900);
      expect(morph, `held at ${await page.evaluate(() => scrollY)}`).toBe("settled");
      const s = await state(page);
      const near = (await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("main [data-formation]")]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > -60 && r.top < innerHeight * 0.75; })
          .map((e) => e.dataset.formation!),
      )).map(keyOf);
      if (s.active !== "none") {
        expect(near).toContain(s.active);
        expect(await lit(page), `${s.active} drawn`).toBeGreaterThan(0.004);
        seen.add(s.active!);
      }
    };
    const tried = new Set<string>();
    const every = Math.round(await page.evaluate(() => (innerWidth < 1024 ? 1.2 : 0.55) * innerHeight) / 40);
    for (const dir of [1, -1]) {
      for (let i = 0; ; i++) {
        await page.mouse.wheel(0, 40 * dir);
        await page.waitForTimeout(50);
        const y = await page.evaluate(() => scrollY);
        // A section whose middle half holds the reading line, so a chapter shorter than the rest stride is still read.
        const under = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main [data-formation]")].find((e) => {
          const r = e.getBoundingClientRect();
          return r.top + r.height / 4 <= innerHeight * 0.4 && r.bottom - r.height / 4 > innerHeight * 0.4;
        })?.dataset.formation);
        // About a screen between rests; phone chapters run taller.
        const fresh = !!under && !tried.has(keyOf(under));
        if (fresh) tried.add(keyOf(under));
        if (i % every === every - 1 || fresh) await rest();
        if ((dir > 0 && y >= end) || (dir < 0 && y <= 0)) break;
      }
      await rest();
    }
    expect([...seen].sort()).toEqual([...all].sort());
  });
});
