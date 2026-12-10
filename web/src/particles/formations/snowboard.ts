import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";

type V = [number, number, number];

const SEED = 73;
const PEAK = 3;
const FOOT = -3;
/** The fall line down the middle of the face; the trail weaves across it. */
export const RIDGE_X = 0;

const halfWidth = (y: number) => 0.7 + ((PEAK - y) / (PEAK - FOOT)) * 3.9;
const face = (x: number, y: number) => 0.7 * (1 - Math.min(1, Math.abs(x - RIDGE_X) / halfWidth(y)));

/** Carved S-trail for s in 0..1, top to bottom; swings wider as it descends. */
export function trailPoint(s: number): V {
  const y = PEAK - 0.5 - s * (PEAK - FOOT - 0.7);
  const x = RIDGE_X + (0.35 + 1.1 * s) * Math.sin(s * 3 * Math.PI);
  return [x, y, face(x, y) + 0.05];
}

// Turn apexes of sin(3 pi s): where the edge digs in and throws powder.
const APEX = [1 / 6, 1 / 2, 5 / 6];

const snowboard: FormationDef = {
  view: { w: 8.6, h: 6.8, spin: 0.05, tilt: 0.03, pitch: 0.08, drag: true, swing: 0 },
  portrait: { w: 9.4 },
  build(n) {
    const r = mulberry(SEED);
    const w = new Writer(n);
    const dustN = Math.floor(n * 0.05);
    const trailN = Math.floor(n * 0.22);
    const sprayN = Math.floor(n * 0.1);
    const ridgeN = Math.floor(n * 0.12);
    const faceN = n - dustN - trailN - sprayN - ridgeN;
    for (let k = 0; k < faceN; k++) {
      const y = FOOT + r() * (PEAK - FOOT);
      const x = RIDGE_X + (r() * 2 - 1) * halfWidth(y);
      w.put(x, y, face(x, y) + gauss(r) * 0.02, 0.55 + (y - FOOT) * 0.02, 0.2 + 0.25 * r(), MODE.STATIC);
    }
    // The skyline: a jagged edge down each flank, brighter than the face.
    for (let k = 0; k < ridgeN; k++) {
      const side = k % 2 ? 1 : -1;
      const y = FOOT + r() * (PEAK - FOOT);
      const jag = 0.12 * Math.sin(y * 7.3 + side) + 0.08 * Math.sin(y * 17.1);
      const x = RIDGE_X + side * (halfWidth(y) + jag);
      w.put(x, y, face(x, y), 0.6, 0.85, MODE.SHIMMER);
    }
    for (let k = 0; k < trailN; k++) {
      const [x, y, z] = trailPoint(r());
      w.put(x + gauss(r) * 0.03, y, z, 0.05 + r() * 0.06, 0.95, MODE.STATIC);
    }
    for (let k = 0; k < sprayN; k++) {
      const s = APEX[k % APEX.length]!;
      const [x, y, z] = trailPoint(s);
      // Powder leaves on the outside of the turn and arcs up.
      const out = Math.sign(x - RIDGE_X) || 1;
      w.put(x, y, z, 0.5, 0.9, MODE.SPRAY, r(), out * (0.6 + r() * 1.6), 0.4 + r() * 1.2, gauss(r) * 0.4);
    }
    while (!w.full) w.put((r() * 2 - 1) * 5.8, (r() * 2 - 1) * 4.6, -1 - r() * 4, r(), 0.05 + r() * r() * 0.35);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { snowboard };
