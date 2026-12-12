import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { gauss, mulberry } from "../rand";
import { MODE, Writer } from "../writer";
import { pageDust } from "./dust";

const SEED = 3;
const COLS = 5;
const ROWS = 5;
const TW = 0.92;
const TH = 1.18;
const GAP = 0.16;
const WALL_W = COLS * TW + (COLS - 1) * GAP;
const WALL_H = ROWS * TH + (ROWS - 1) * GAP;
const HUES = [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1];
const STREAM_SHARE = 0.6;

// The streams variant draws the same tile points, so the morph from the wall moves the same particles.
function mosaicBuild(n: number, streams: boolean): Formation {
  const r = mulberry(SEED);
  const split = mulberry(SEED + 1);
  const w = new Writer(n);
  const dustN = Math.floor(n * 0.07);
  const per = Math.floor((n - dustN) / (COLS * ROWS));
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cx = -WALL_W / 2 + TW / 2 + col * (TW + GAP);
      const cy = WALL_H / 2 - TH / 2 - row * (TH + GAP);
      const cz = -0.09 * cx * cx;
      const hue = HUES[Math.floor(r() * HUES.length)]!;
      const hue2 = HUES[Math.floor(r() * HUES.length)]!;
      const kind = Math.floor(r() * 4);
      const sx = (r() - 0.5) * 0.4;
      const sy = (r() - 0.5) * 0.4;
      const img = (x: number, y: number): [number, number] => {
        const sub = Math.hypot(x - sx * 0.5, (y - sy * 0.3) * 0.85);
        if (kind === 0) {
          const head = Math.hypot(x, y - 0.12) < 0.16 ? 1 : 0;
          const body = Math.hypot(x * 0.8, y + 0.32) < 0.3 ? 0.9 : 0;
          return [Math.max(head, body, 0.12 + 0.15 * (y + 0.5)), head || body ? hue2 : hue];
        }
        if (kind === 1) {
          const inTri = x > -0.1 && x < 0.14 && Math.abs(y) < (0.14 - x) * 0.9;
          return [inTri ? 1 : 0.2 + 0.25 * Math.exp(-sub * sub * 6), inTri ? 0.98 : hue];
        }
        if (kind === 2) {
          const orb = Math.exp(-sub * sub * 30);
          return [Math.max(orb, y < -0.2 ? 0.5 : 0.08), orb > 0.4 ? hue2 : hue];
        }
        const av = Math.hypot(x + 0.28, y - 0.34) < 0.09 ? 1 : 0;
        const line =
          y < 0.15 && y > -0.38 && Math.abs((((y + 1) * 12) % 1) - 0.5) < 0.2 && x < 0.38 - (y < -0.25 ? 0.3 : 0) && x > -0.38;
        return [av ? 1 : line ? 0.8 : 0.08, av ? hue2 : hue];
      };
      let made = 0;
      let guard = 0;
      while (made < per && guard < per * 20) {
        guard++;
        let lx: number;
        let ly: number;
        let b: number;
        let h: number;
        if (r() < 0.16) {
          const t = r() * 2 * (TW + TH);
          if (t < TW) [lx, ly] = [t - TW / 2, TH / 2];
          else if (t < TW + TH) [lx, ly] = [TW / 2, TH / 2 - (t - TW)];
          else if (t < 2 * TW + TH) [lx, ly] = [TW / 2 - (t - TW - TH), -TH / 2];
          else [lx, ly] = [-TW / 2, -TH / 2 + (t - 2 * TW - TH)];
          b = 0.5;
          h = hue;
        } else {
          lx = (r() - 0.5) * TW;
          ly = (r() - 0.5) * TH;
          const [v, hh] = img(lx / TW, ly / TH);
          if (r() > v) continue;
          b = 0.15 + v * 0.6;
          h = hh;
        }
        const x = cx + lx;
        const y = cy + ly;
        const z = cz + gauss(r) * 0.015;
        const u = r();
        const bright = b + r() * 0.1;
        // Each row empties into its own lane to the right of the wall, thinned to a ribbon.
        if (streams && split() < STREAM_SHARE) {
          w.put(x, y, z, h, bright, MODE.FLOW, u, WALL_W / 2 + 0.6 + split() * 0.5, cy + ly * 0.15, 0.1 * gauss(split));
        } else {
          w.put(x, y, z, h, bright, MODE.TILE, u, cx, cy, cz);
        }
        made++;
      }
    }
  }
  pageDust(w, r, n - w.i);
  return w.finish();
}

const view = { w: 6.8, h: 7.4, spin: 0, tilt: 0, pitch: -0.08, drag: false, swing: 0 };
// The stream lanes reach x = 3.72, past the landscape half-width.
const portrait = { w: 7.6 };

export const formations: Partial<Record<FormationId, FormationDef>> = {
  mosaic: { view, portrait, build: (n) => mosaicBuild(n, false) },
  "mosaic-streams": { view, portrait, build: (n) => mosaicBuild(n, true) },
};
