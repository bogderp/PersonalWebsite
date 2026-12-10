import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { MODE, Writer, gauss, mulberry } from "../writer";
import { rot, softDust } from "./dust";

const SEED = 2;
const H = 8;
const R = 1.25;
const TWIST = 1.05;
const RUNGS = 34;
const COLS = 10;
const COL_GAP = 0.56;
const BASE_HUES = [0.0, 1.0, 0.3, 0.7];

function helixBuild(n: number): Formation {
  const r = mulberry(SEED);
  const w = new Writer(n);
  const dustN = Math.floor(n * 0.08);
  for (let k = 0; k < n - dustN; k++) {
    const kind = r();
    if (kind < 0.52) {
      const y = (r() - 0.5) * H;
      const strand = r() < 0.5 ? 0 : Math.PI;
      const a = y * TWIST + strand;
      const tube = 0.1;
      w.put(
        Math.cos(a) * R + gauss(r) * tube,
        y + gauss(r) * tube * 0.5,
        Math.sin(a) * R + gauss(r) * tube,
        strand === 0 ? r() * 0.08 : 0.92 + r() * 0.08,
        0.45 + r() * 0.5,
      );
    } else if (kind < 0.9) {
      const ri = Math.floor(r() * RUNGS);
      const y = ((ri + 0.5) / RUNGS - 0.5) * H;
      const a = y * TWIST;
      const u = r();
      const x0 = Math.cos(a) * R;
      const z0 = Math.sin(a) * R;
      const pair = (ri * 7) % 4;
      const hue = u < 0.5 ? BASE_HUES[pair]! : BASE_HUES[3 - pair]!;
      w.put(
        x0 - 2 * x0 * u + gauss(r) * 0.025,
        y + gauss(r) * 0.025,
        z0 - 2 * z0 * u + gauss(r) * 0.025,
        hue,
        0.25 + 0.35 * Math.abs(u - 0.5) * 2 + r() * 0.15,
      );
    } else {
      const y = (r() - 0.5) * H * 1.1;
      const a = r() * 6.283;
      const rad = R * (1.1 + r() * 0.8);
      w.put(Math.cos(a) * rad, y, Math.sin(a) * rad, 0.45 + r() * 0.2, 0.05 + r() * 0.15);
    }
  }
  softDust(w, r, n - w.i, rot(6.8), rot(9.6), 1.5, -3);
  return w.finish();
}

// The strands read out as sequencer columns: dashed bases with a head scanning down each one.
function unwindBuild(n: number): Formation {
  const r = mulberry(SEED + 1);
  const w = new Writer(n);
  const dustN = Math.floor(n * 0.08);
  const span = (COLS - 1) * COL_GAP;
  while (w.i < n - dustN) {
    const c = Math.floor(r() * COLS);
    const y = (r() - 0.5) * H;
    const block = Math.floor((y + H / 2) / 0.26 + c * 3);
    if (block % 4 === 3) continue;
    const hue = BASE_HUES[(block * 7 + c) & 3]!;
    const u = ((H / 2 - y) / H + c * 0.1) % 1;
    w.put(c * COL_GAP - span / 2 + gauss(r) * 0.03, y, gauss(r) * 0.05, hue, 0.35 + r() * 0.6, MODE.SEQUENCE, u);
  }
  softDust(w, r, n - w.i, rot(6.8), rot(9.6), 1.5, -3);
  return w.finish();
}

export const formations: Partial<Record<FormationId, FormationDef>> = {
  helix: {
    view: { w: 5, h: 8.6, spin: 0.45, tilt: 0.42, pitch: 0, drag: true, swing: 0 },
    build: (n) => helixBuild(n),
  },
  "helix-unwind": {
    view: { w: 5.4, h: 8.6, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
    build: (n) => unwindBuild(n),
  },
};
