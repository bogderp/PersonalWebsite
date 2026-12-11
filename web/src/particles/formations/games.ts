import type { FormationId } from "../ids";
import { mulberry } from "../rand";
import type { FormationDef } from "../types";
import { pageDust } from "./dust";
import { MODE, Writer } from "../writer";

/** Pixel size; a power of two so grid positions are exact in float32. */
export const CELL = 0.25;
const COLS = 30;
const ROWS = 20;
const SEED = 41;

type Part = "body" | "pad" | "key" | "screen" | "pill";
interface Cell {
  x: number;
  y: number;
  part: Part;
  hue: number;
}

const BRIGHT: Record<Part, number> = { body: 0.4, pad: 0.95, key: 0.9, screen: 0.7, pill: 0.7 };

// An original handheld: chamfered slab with two grips, a plus-shaped pad, four keys, a slit screen and two pills.
function layout(): Cell[] {
  const cells = new Map<string, Cell>();
  const set = (i: number, j: number, part: Part, hue: number) => cells.set(`${i},${j}`, { x: i, y: j, part, hue });
  for (let a = 0; a < COLS; a++) {
    for (let b = 0; b < ROWS; b++) {
      const i = a - COLS / 2 + 0.5, j = b - ROWS / 2 + 0.5;
      const slab = (Math.abs(i) / 14.6) ** 6 + (Math.abs(j - 1) / 5.8) ** 6 <= 1;
      const grip = [-1, 1].some((s) => ((i - s * 9.5) / 4.6) ** 2 + ((j + 4.2) / 5.6) ** 2 <= 1);
      if (slab || grip) set(a - COLS / 2, b - ROWS / 2, "body", 0.02);
    }
  }
  // Each part is carved out with a one-cell gap, then drawn.
  const inlay = (shape: [number, number][], part: Part, hue: (k: number) => number) => {
    for (const [x, y] of shape) for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) cells.delete(`${x + di},${y + dj}`);
    shape.forEach(([x, y], k) => set(x, y, part, hue(k)));
  };
  const rect = (x0: number, y0: number, w: number, h: number, keep = (_i: number, _j: number) => true) => {
    const out: [number, number][] = [];
    for (let i = x0; i < x0 + w; i++) for (let j = y0; j < y0 + h; j++) if (keep(i, j)) out.push([i, j]);
    return out;
  };
  inlay(rect(-12, -4, 7, 7, (i, j) => Math.abs(i + 9) <= 1 || Math.abs(j + 1) <= 1), "pad", () => 0.55);
  [[8, 2], [8, -4], [5, -1], [11, -1]].forEach(([x, y], k) => inlay(rect(x! - 1, y! - 1, 2, 2), "key", () => 0.1 + k * 0.17));
  inlay(rect(-6, 2, 11, 5, (i, j) => i === -6 || i === 4 || j === 2 || j === 6), "screen", () => 0.3);
  inlay([...rect(-5, -6, 3, 1), ...rect(1, -6, 3, 1)], "pill", () => 0.82);
  return [...cells.values()];
}

/** Cell-space centres of each control, for the Konami hint; cells scale by CELL. */
export const PAD_SPOTS = { up: [-9, 1], down: [-9, -3], left: [-11, -1], right: [-7, -1], b: [4.5, -1.5], a: [10.5, -1.5] } as const;

const games: FormationDef = {
  view: { w: 8.4, h: 6, spin: 0.05, tilt: 0.04, pitch: 0.05, drag: false, swing: 0, phoneTilt: true },
  build(n) {
    const r = mulberry(SEED);
    const cells = layout();
    const w = new Writer(n);
    const dustN = Math.floor(n * 0.06);
    while (w.i < n - dustN) {
      const c = cells[Math.floor(r() * cells.length)]!;
      const x = c.x * CELL, y = c.y * CELL;
      const z = (Math.floor(r() * 3) - 1) * CELL * 0.5;
      // The lower body crumbles: odds of dropping rise with depth below the screen line.
      const crumble = c.part === "body" ? Math.min(0.85, Math.max(0, (-1.5 - c.y) / 7)) : 0;
      if (r() < crumble) w.put(x, y, z, c.hue, BRIGHT.body, MODE.FALL, r(), 0, 1.5 + r() * 2, 0);
      else w.put(x, y, z, c.hue, BRIGHT[c.part] * (0.7 + 0.3 * r()), MODE.STATIC);
    }
    pageDust(w, r, n - w.i);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { games };
