import { mulberry } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";
import { emit, fill, haze, line, outline, type Pt } from "./plot";

// Shared seed: the /making-of toggle morphs between the two tiers, so the same points re-spend.
const SEED = 43;
const VW = 10;
const VH = 5.6;
// The pool square's side tracks the tier's grid edge: 320 against 512 points.
const BIG = 3;
const SMALL = BIG * (320 / 512);
const POOL_X = -3.4;
const GROUND = -1.9;
const TOWERS = [
  { x: 0.05, h: 2.1 },
  { x: 1.05, h: 3.1 },
  { x: 2.05, h: 1.7 },
  { x: 3.05, h: 3.5 },
  { x: 4.05, h: 2.5 },
];
const TW = 0.62;
const LOOK = 1;
const CAM: Pt = [1.36, 2.35];

const towerFill = (k: number): Pt[] => fill(TOWERS[k]!.x, GROUND, TW, TOWERS[k]!.h, 5, Math.round(TOWERS[k]!.h / 0.13));
const towerEdge = (k: number, step: number): Pt[] => outline(TOWERS[k]!.x, GROUND, TW, TOWERS[k]!.h, step);

function shared(w: Writer, r: () => number, n: number) {
  emit(w, r, line(-0.4, GROUND, 4.9, GROUND, 0.1), Math.floor(n * 0.04), 0.5, 0.5);
  emit(w, r, line(POOL_X + BIG / 2 + 0.15, 0, -0.35, 0, 0.12), Math.floor(n * 0.02), 0.45, 0.5);
  emit(w, r, [...line(-0.55, 0.16, -0.35, 0, 0.07), ...line(-0.55, -0.16, -0.35, 0, 0.07)], Math.floor(n * 0.01), 0.5, 0.5);
  // The camera: a small eye over the landmark it looks at, with a faint view cone.
  const [cx, cy] = CAM;
  const lx = TOWERS[LOOK]!.x, top = GROUND + TOWERS[LOOK]!.h;
  emit(w, r, [...line(cx - 0.22, cy + 0.2, cx + 0.22, cy + 0.2, 0.07), ...line(cx - 0.22, cy + 0.2, cx, cy - 0.1, 0.07), ...line(cx + 0.22, cy + 0.2, cx, cy - 0.1, 0.07)], Math.floor(n * 0.03), 1, 0.1);
  emit(w, r, [...line(cx, cy - 0.1, lx - 0.15, top + 0.08, 0.14), ...line(cx, cy - 0.1, lx + TW + 0.15, top + 0.08, 0.14)], Math.floor(n * 0.015), 0.22, 0.1);
}

/** Phones and most laptops: a 320² pool, so only the landmark in view carries full detail. */
const swap: FormationDef = {
  view: { w: VW, h: VH, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
    const w = new Writer(n);
    const y0 = -SMALL / 2;
    emit(w, r, fill(POOL_X - SMALL / 2, y0, SMALL, SMALL, 10, 10), Math.floor(n * 0.2), 0.9, 0);
    emit(w, r, outline(POOL_X - BIG / 2, -BIG / 2, BIG, BIG, 0.19), Math.floor(n * 0.03), 0.14, 0.9);
    shared(w, r, n);
    emit(w, r, towerFill(LOOK), Math.floor(n * 0.2), 0.95, 0);
    for (const k of [0, 2]) emit(w, r, towerEdge(k, 0.13), Math.floor(n * 0.05), 0.5, 0.45);
    for (const k of [3, 4]) emit(w, r, towerEdge(k, 0.34), Math.floor(n * 0.035), 0.32, 0.9);
    // Detail borrowed from the far blocks: points ride from the far tower to the one in view.
    const far = TOWERS[3]!, near = TOWERS[LOOK]!;
    for (let k = 0; k < Math.floor(n * 0.05) && !w.full; k++) {
      const a: Pt = [far.x + TW / 2 + (r() - 0.5) * 0.2, GROUND + far.h + 0.15];
      const b: Pt = [near.x + TW + 0.12, GROUND + near.h * (0.6 + 0.35 * r())];
      w.put(a[0], a[1], 0, 0.55 + r() * 0.1, 0.35 + r() * 0.2, MODE.FLOW, r(), b[0], b[1], 0);
    }
    haze(w, r, VW, VH);
    return w.finish();
  },
};

/** Roomy desktops: a 512² pool, every landmark in full detail and nothing swapped. */
const full: FormationDef = {
  view: swap.view,
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
    const w = new Writer(n);
    emit(w, r, fill(POOL_X - BIG / 2, -BIG / 2, BIG, BIG, 16, 16), Math.floor(n * 0.23), 0.9, 0);
    shared(w, r, n);
    TOWERS.forEach((_, k) => emit(w, r, towerFill(k), Math.floor(n * 0.11), k === LOOK ? 0.95 : 0.8, k === LOOK ? 0 : 0.2));
    haze(w, r, VW, VH);
    return w.finish();
  },
};

export const formations = { "dot-budget": swap, "dot-budget-full": full };
