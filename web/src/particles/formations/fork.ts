import { mulberry } from "../rand";
import type { FormationDef } from "../types";
import { Writer } from "../writer";
import { curve, emit, haze, line, ring, type Pt } from "./plot";

const SEED = 41;
const VW = 10;
const VH = 5;
const YS = [1.8, 0.6, -0.6, -1.8];
const TAKEN = 1;
const SPLIT: Pt = [-1.4, 0];
const JOIN: Pt = [2.7, YS[TAKEN]!];
const STEP = 0.11;

const ty = YS[TAKEN]!;
export const FORK = {
  stem: line(-4.8, 0, SPLIT[0], 0, STEP),
  taken: [...curve(SPLIT, [0.1, ty], [1.9, ty], STEP), ...line(1.9, ty, 4.1, ty, STEP).slice(1)],
  // The other options swing out, then fold back into the chosen path: considered, and part of the call.
  others: YS.filter((_, k) => k !== TAKEN).map((y): Pt[] => {
    const mid: Pt = [0.9, ty + (y - ty) * 0.6];
    return [...curve(SPLIT, [-0.3, y], mid, STEP), ...curve(mid, [1.9, ty + (y - ty) * 0.08], JOIN, STEP).slice(1)];
  }),
  node: { x: 4.5, y: ty },
};

// The cold open: one path meets four options; the three not taken merge into the chosen one, which carries on.
export const fork: FormationDef = {
  view: { w: VW, h: VH, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
    const w = new Writer(n);
    emit(w, r, FORK.stem, Math.floor(n * 0.16), 0.9, 0);
    emit(w, r, FORK.taken, Math.floor(n * 0.2), 0.95, 0);
    emit(w, r, ring(FORK.node.x, FORK.node.y, 0.36, 0.09), Math.floor(n * 0.1), 1, 0.1);
    emit(w, r, ring(FORK.node.x, FORK.node.y, 0.14, 0.09), Math.floor(n * 0.03), 1, 0.1);
    // Each arm warms from the second tone toward the first as it joins, brightening a little on the way.
    for (const arm of FORK.others) {
      const third = Math.ceil(arm.length / 3);
      [0, 1, 2].forEach((c) => emit(w, r, arm.slice(c * third, (c + 1) * third), Math.floor(n * 0.035), 0.3 + c * 0.1, 0.95 - c * 0.3));
    }
    haze(w, r, VW, VH);
    return w.finish();
  },
};

export const formations = { fork };
