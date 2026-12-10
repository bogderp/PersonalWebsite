import { gauss, mulberry } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";

const RADIUS = 2.4;

// Fallback for any formation that fails to load: a quiet sphere shell with a halo of dust.
export const placeholder: FormationDef = {
  view: { w: 6, h: 6, spin: 0.12, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? 1);
    const w = new Writer(n);
    const dustN = Math.floor(n * 0.1);
    const unit = (): [number, number, number] => {
      const x = gauss(r), y = gauss(r), z = gauss(r);
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    for (let k = 0; k < n - dustN; k++) {
      const [x, y, z] = unit();
      const s = RADIUS + gauss(r) * 0.04;
      w.put(x * s, y * s, z * s, (y + 1) / 2, 0.45 + r() * 0.5, MODE.STATIC);
    }
    while (!w.full) {
      const [x, y, z] = unit();
      const s = RADIUS * 1.2 + r() * RADIUS * 0.5;
      w.put(x * s, y * s, z * s, r(), 0.05 + r() * r() * 0.35, MODE.STATIC);
    }
    return w.finish();
  },
};
