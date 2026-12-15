import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { pageDust } from "./dust";
import { MODE, Writer } from "../writer";
import { openSplit } from "./open-split";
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

// Samples the h1's own type (same family, weight 700, expanded width) so particles land on the HTML name.
// The frame is the font's content box, which is what the director measures on the spans.
export const name: FormationDef = {
  thread: "main",
  data: skylineUrl,
  view: { w: VIEW_W, h: 4.4, spin: 0, tilt: 0, pitch: 0, drag: true, swing: 0.3 },
  build(n, ctx) {
    // One stream per group, fixed draws per sample: resizing a group appends or drops its tail only.
    const seed = ctx.seed ?? SEED;
    const rn = mulberry(seed);
    const rs = mulberry(seed + 0x9e3779b9);
    const rd = mulberry(seed + 0x3c6ef372);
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
    const skyN = sky.length ? Math.floor(n * split.sky) : 0;
    const nameN = Math.floor(n * split.name);
    for (let k = 0; k < nameN; k++) {
      const j = Math.floor(rn() * (on.length / 2)) * 2;
      const px = on[j]! + (rn() * 2 - 1) * 1.6;
      const py = on[j + 1]! + (rn() * 2 - 1) * 1.6;
      const t = 0.75 * (px / frameW) + 0.25 * (py / frameH);
      // aux x = 1 + glyph order (mode 0 ignores aux), read only by the intro.
      w.put((px - frameW / 2) * s, -(py - frameH / 2) * s, gauss(rn) * 0.05, t * 0.94 + rn() * 0.06, 0.2 + rn() * 0.45, MODE.STATIC, 0, 1 + glyphAt(on[j]!, on[j + 1]!) / glyphs);
    }
    // The shader spans these across the viewport bottom: x in -1..1, y 0..1 of the skyline height.
    // aux y = building draw order, z = building top, read only by the draw intro.
    const bs = skyN ? skyBuildings(sky, rs, SKY_CHUNKS) : null;
    for (let k = 0; k < skyN; k++) {
      const j = Math.floor(rs() * (sky.length / 3)) * 3;
      const x = sky[j]! / 32767;
      const y = sky[j + 1]! / 32767;
      const b = bs!.of(x);
      w.put(x, y, gauss(rs) * 0.15, (x + 1) / 2, 0.32 + rs() * 0.4, MODE.SKY, 0, SKY_RATIO, bs!.order[b]!, bs!.top[b]!);
    }
    pageDust(w, rd, n - w.i);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { name };
