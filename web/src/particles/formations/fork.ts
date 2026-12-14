import { mulberry } from "../rand";
import type { FormationDef } from "../types";
import { Writer } from "../writer";
import { curve, emit, haze, line, ring, type Pt } from "./plot";

const SEED = 41;
const VW = 10;
const VH = 5;
const YS = [1.8, 0.6, -0.6, -1.8];
const TAKEN = 1;

// /making-of cold open: one path meets four options; three stop at a cross, one carries on to a node.
export const fork: FormationDef = {
  view: { w: VW, h: VH, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
    const w = new Writer(n);
    const step = 0.11;
    const split: Pt = [-1.4, 0];
    emit(w, r, line(-4.8, 0, split[0], 0, step), Math.floor(n * 0.16), 0.9, 0);
    YS.forEach((y, k) => {
      const end: Pt = [1.9, y];
      const arm = curve(split, [0.1, y], end, step);
      if (k === TAKEN) {
        emit(w, r, [...arm, ...line(1.9, y, 4.1, y, step)], Math.floor(n * 0.2), 0.95, 0);
        emit(w, r, ring(4.5, y, 0.36, 0.09), Math.floor(n * 0.1), 1, 0.1);
        emit(w, r, ring(4.5, y, 0.14, 0.09), Math.floor(n * 0.03), 1, 0.1);
      } else {
        emit(w, r, arm, Math.floor(n * 0.09), 0.2, 0.95);
        const c = 0.17;
        emit(w, r, [...line(2.3 - c, y - c, 2.3 + c, y + c, 0.085), ...line(2.3 - c, y + c, 2.3 + c, y - c, 0.085)], Math.floor(n * 0.04), 0.3, 0.95);
      }
    });
    haze(w, r, VW, VH);
    return w.finish();
  },
};

export const formations = { fork };
