import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { softDust } from "./dust";
import { Writer } from "../writer";

const SEED = 10;

const LINES = ["Bogdan", "Pozderca"];
const FONT_PX = 160;
const LINE = 0.92; // h1 line-height
const DUST = 0.1;
const VIEW_W = 12;
// Dust range in formation units; the director scales the formation to the h1, so this must reach the
// farthest viewport edge from the name (2560x1080 sideways, 375x812 downwards) at the dust's depth.
const DUST_RX = 50;
const DUST_RY = 27;

// Samples the h1's own type (same family, weight 700, expanded width) so particles land on the HTML name.
// The frame is the font's content box, which is what the director measures on the spans.
export const name: FormationDef = {
  thread: "main",
  view: { w: VIEW_W, h: 4.4, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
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
    const s = VIEW_W / frameW;
    const dust = Math.floor(n * DUST);
    for (let k = 0; k < n - dust; k++) {
      const j = Math.floor(r() * (on.length / 2)) * 2;
      const px = on[j]! + (r() * 2 - 1) * 1.6;
      const py = on[j + 1]! + (r() * 2 - 1) * 1.6;
      const t = 0.75 * (px / frameW) + 0.25 * (py / frameH);
      w.put((px - frameW / 2) * s, -(py - frameH / 2) * s, gauss(r) * 0.05, t * 0.94 + r() * 0.06, 0.2 + r() * 0.45);
    }
    softDust(w, r, n - w.i, DUST_RX, DUST_RY, -2, -8);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { name };
