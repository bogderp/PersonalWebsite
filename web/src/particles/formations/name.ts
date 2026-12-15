import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { FIELD_SHARE, MODE, Writer } from "../writer";
import { DUST_RANGE, openSplit } from "./open-split";
import { skyBuildings } from "./sky-buildings";
import { SKY_PACKED, skylineUrl, unpackSkyline } from "./skyline-src";

const SEED = 10;

const LINES = ["Bogdan", "Pozderca"];
const FONT_PX = 160;
const LINE = 0.92; // h1 line-height
const VIEW_W = 12;
// The draw intro paints the skyline in this many runs (owner: 10-15; fewer reads faster).
const SKY_CHUNKS = 12;
// Skyline height over half its width, from tests/unit/skyline-data.test.ts.
const SKY_RATIO = 0.617;
// The default split shows the same dust density as every other beat (Writer.levelField).
const DUST_KEEP = FIELD_SHARE / DUST_RANGE.def;

// Samples the h1's own type (same family, weight 700, expanded width) so particles land on the HTML name.
// The frame is the font's content box, which is what the director measures on the spans.
export const name: FormationDef = {
  thread: "main",
  data: skylineUrl,
  view: { w: VIEW_W, h: 4.4, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0.3 },
  build(n, ctx) {
    const seed = ctx.seed ?? SEED;
    const w = new Writer(n);
    const cv = document.createElement("canvas");
    const c = cv.getContext("2d", { willReadFrequently: true })!;
    const set = (g: CanvasRenderingContext2D) => {
      g.font = `700 ${FONT_PX}px ${ctx.font ?? "sans-serif"}`;
      (g as unknown as { fontStretch: string }).fontStretch = "expanded";
      (g as unknown as { letterSpacing: string }).letterSpacing = "-0.02em";
    };
    set(c);
    const ms = LINES.map((l) => c.measureText(l));
    const asc = ms[0]!.fontBoundingBoxAscent ?? FONT_PX * 0.88;
    const desc = ms[0]!.fontBoundingBoxDescent ?? FONT_PX * 0.21;
    const frameW = Math.max(...ms.map((m) => m.width));
    const step = FONT_PX * LINE;
    const frameH = step * (LINES.length - 1) + asc + desc;
    cv.width = Math.ceil(frameW);
    cv.height = Math.ceil(frameH);
    set(c);
    c.fillStyle = "#fff";
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    LINES.forEach((l, k) => c.fillText(l, 0, asc + k * step));
    const img = c.getImageData(0, 0, cv.width, cv.height).data;
    const on: number[] = [];
    for (let y = 0; y < cv.height; y += 2) for (let x = 0; x < cv.width; x += 2) if (img[(y * cv.width + x) * 4 + 3]! > 120) on.push(x, y);
    // Glyph per sample, so the letters intro can assemble the name one glyph at a time; lines are
    // inked alone because one line's descenders overlap the next line's caps.
    const inks = LINES.map((l, k) => {
      c.clearRect(0, 0, cv.width, cv.height);
      c.fillText(l, 0, asc + k * step);
      return c.getImageData(0, 0, cv.width, cv.height).data;
    });
    const edges = LINES.map((l) => [...l].map((_, k) => c.measureText(l.slice(0, k + 1)).width));
    const glyphs = LINES.join("").length;
    const glyphAt = (px: number, py: number) => {
      const line = Math.max(0, inks.findIndex((d) => d[(py * cv.width + px) * 4 + 3]! > 0));
      const k = edges[line]!.findIndex((e) => px < e);
      return LINES.slice(0, line).join("").length + (k < 0 ? edges[line]!.length - 1 : k);
    };
    const s = VIEW_W / frameW;
    const sky = !ctx.data ? new Int16Array(0) : SKY_PACKED ? unpackSkyline(ctx.data) : new Int16Array(ctx.data);
    const split = openSplit(ctx.split);
    // Write index k is the slot's rank (finish() permutes by n alone) and its draws hash k alone, so a share
    // change flips only the slots between the old and new cut; every other slot keeps a byte-identical target.
    // Skyline | name | dust: either outer slider moved with the other outer one locked moves a single cut.
    const cutSky = Math.round(n * split.sky);
    const cutName = Math.max(cutSky, Math.min(n, Math.round(n * (split.sky + split.name))));
    const at = (k: number, g: number) => mulberry((Math.imul(seed, 0x2c1b3c6d) + Math.imul(k, 0x9e3779b1) + g * 0x7f4a7c15) >>> 0);
    // The shader spans the skyline across the viewport bottom: x in -1..1, y 0..1 of the skyline height.
    // aux y = building draw order, z = building top, read only by the draw intro.
    const bs = sky.length ? skyBuildings(sky, mulberry(seed + 0x9e3779b9), SKY_CHUNKS) : null;
    for (let k = 0; k < n; k++) {
      if (k < cutSky && bs) {
        const r = at(k, 1);
        const j = Math.floor(r() * (sky.length / 3)) * 3;
        const x = sky[j]! / 32767;
        const y = sky[j + 1]! / 32767;
        const b = bs.of(x);
        w.put(x, y, gauss(r) * 0.15, (x + 1) / 2, 0.32 + r() * 0.4, MODE.SKY, 0, SKY_RATIO, bs.order[b]!, bs.top[b]!);
      } else if (k >= cutSky && k < cutName) {
        const r = at(k, 2);
        const j = Math.floor(r() * (on.length / 2)) * 2;
        const px = on[j]! + (r() * 2 - 1) * 1.6;
        const py = on[j + 1]! + (r() * 2 - 1) * 1.6;
        const t = 0.75 * (px / frameW) + 0.25 * (py / frameH);
        // aux x = 1 + glyph order (mode 0 ignores aux), read only by the intro.
        w.put((px - frameW / 2) * s, -(py - frameH / 2) * s, gauss(r) * 0.05, t * 0.94 + r() * 0.06, 0.2 + r() * 0.45, MODE.STATIC, 0, 1 + glyphAt(on[j]!, on[j + 1]!) / glyphs);
      } else {
        // Fixed keep odds, not levelField's count-based ones, so the dust slider adds or drops dust in place.
        const r = at(k, 3);
        w.put(0, 0, 0, r(), 0.12 + r() * r() * 0.4, MODE.FIELD, DUST_KEEP);
      }
    }
    return w.finish(false);
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { name };
