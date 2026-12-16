import type { Page } from "@playwright/test";
import sharp from "sharp";

const KEY: Record<string, string> = { "dot-budget": "budget", "dot-budget-full": "budget" };
export const keyOf = (f: string) => KEY[f] ?? f;
export const LAYER_7 = '[data-formation="ship"], [data-layer="ship"]';

export const mkState = (page: Page) =>
  page.evaluate(() => ({ active: document.documentElement.dataset.mkActive, morph: document.documentElement.dataset.mkMorph }));

/** Formations the page has built so far (its data-mk-built readiness signal). */
export const built = (page: Page) => page.evaluate(() => (document.documentElement.dataset.mkBuilt ?? "").split(" "));

/** Share of the model's box lit by dots; the faint field alone stays well under the floor. */
export async function lit(page: Page): Promise<number> {
  const box = await page.evaluate(() => {
    const s = document.documentElement.dataset.mkStage?.split(",").map(Number);
    if (s) return { x: s[0]!, y: s[1]!, width: s[2]!, height: s[3]! };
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
