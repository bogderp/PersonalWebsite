import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";

// The shader's PULSE mode reads the bar from u * 24, so the ring has exactly that many.
export const BARS = 24;
export const BEAT_S = 60 / 120;
const STEP_S = BEAT_S / 2;
const RING = 3;
const FLOOR = -1.3;
const HEIGHT = 3.1;
const SEED = 57;

// Eight eighth-notes: accents on the beats, seeded ghost notes between them. No audio is involved.
const ACCENT = (() => {
  const r = mulberry(SEED);
  return Array.from({ length: 8 }, (_, s) => (s % 2 === 0 ? [1, 0.7, 0.85, 0.7][s / 2]! : 0.15 + r() * 0.35));
})();

const decay = (since: number) => Math.exp(-since * 7);

/** Beat level 0..1, repeating every bar of four beats. */
export function pulse(t: number): number {
  const pos = (((t / STEP_S) % 8) + 8) % 8;
  const s = Math.floor(pos);
  const since = (pos - s) * STEP_S;
  return Math.min(1, Math.max(ACCENT[s]! * decay(since), ACCENT[(s + 7) % 8]! * decay(since + STEP_S)));
}

const music: FormationDef = {
  view: { w: 8, h: 6.2, spin: 0.08, tilt: 0, pitch: 0.5, drag: true, swing: 0 },
  pulse,
  build(n) {
    const r = mulberry(SEED + 1);
    const w = new Writer(n);
    const dustN = Math.floor(n * 0.06);
    const ringN = Math.floor(n * 0.12);
    const barN = n - dustN - ringN;
    for (let k = 0; k < barN; k++) {
      const bar = k % BARS;
      const a = (bar / BARS) * 2 * Math.PI;
      const rad = RING + (r() - 0.5) * 0.2;
      const tan = (r() - 0.5) * 0.28;
      const x = Math.cos(a) * rad - Math.sin(a) * tan;
      const z = Math.sin(a) * rad + Math.cos(a) * tan;
      const f = r();
      w.put(x, FLOOR + f * HEIGHT, z, bar / BARS, 0.35 + 0.6 * f, MODE.PULSE, (bar + 0.5) / BARS, x, FLOOR, z);
    }
    for (let k = 0; k < ringN; k++) {
      const a = r() * 2 * Math.PI;
      const rad = RING * 0.78 + gauss(r) * 0.03;
      w.put(Math.cos(a) * rad, FLOOR, Math.sin(a) * rad, a / (2 * Math.PI), 0.3, MODE.STATIC);
    }
    while (!w.full) w.put((r() * 2 - 1) * 5.8, (r() * 2 - 1) * 4, -1 - r() * 4, r(), 0.05 + r() * r() * 0.35);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { music };
