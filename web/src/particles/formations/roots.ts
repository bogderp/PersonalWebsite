import type { FormationId } from "../ids";
import { gauss, mulberry } from "../rand";
import type { FormationDef, Theme } from "../types";
import { softDust } from "./dust";
import { MODE, Writer } from "../writer";
// no-inline: a 1 KB file would otherwise become a data URL and never be fetched as a .bin.
import dataUrl from "../data/roots.bin?url&no-inline";

const SEED = 11;

// Romania (start, east) streams west over the Atlantic and settles as Michigan (target, west).
const SCALE = 0.62;
const CENTRE = 4.2;
const SPREAD = 0.04;
const DUST = 0.1;

// Flag blue, yellow and red (west to east on the flag), lifted on dark and deepened on light.
const TONES: Record<Theme, number[]> = {
  dark: [0.32, 0.5, 1, 1, 0.82, 0.18, 1, 0.3, 0.38],
  light: [0.1, 0.25, 0.65, 0.72, 0.5, 0, 0.75, 0.1, 0.18],
};

type Pt = [number, number];

// Equirectangular, centred on the outline's own bounding box, 1 world unit = SCALE degrees of latitude.
function parse(buf: ArrayBuffer): Pt[][] {
  const v = new DataView(buf);
  const counts = [v.getUint16(0, true), v.getUint16(2, true)];
  let o = 4;
  return counts.map((c, k) => {
    const raw: Pt[] = [];
    for (let i = 0; i < c; i++, o += 4) raw.push([v.getInt16(o, true) / 100, v.getInt16(o + 2, true) / 100]);
    const lon = raw.map((p) => p[0]), lat = raw.map((p) => p[1]);
    const lonC = (Math.min(...lon) + Math.max(...lon)) / 2;
    const latC = (Math.min(...lat) + Math.max(...lat)) / 2;
    const cos = Math.cos((latC * Math.PI) / 180);
    const cx = k === 0 ? CENTRE : -CENTRE;
    return raw.map<Pt>(([x, y]) => [cx + (x - lonC) * cos * SCALE, (y - latC) * SCALE]);
  });
}

// n points spread along a closed outline by arc length, sorted west to east.
function along(ring: Pt[], n: number, r: () => number): Pt[] {
  const len: number[] = [0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    len.push(len[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = len[ring.length]!;
  const out: Pt[] = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const d = ((k + r()) / n) * total;
    while (len[seg + 1]! < d) seg++;
    const a = ring[seg]!, b = ring[(seg + 1) % ring.length]!;
    const f = (d - len[seg]!) / Math.max(1e-9, len[seg + 1]! - len[seg]!);
    out.push([a[0] + (b[0] - a[0]) * f + gauss(r) * SPREAD, a[1] + (b[1] - a[1]) * f + gauss(r) * SPREAD]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}

export const roots: FormationDef = {
  view: { w: 14, h: 7, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  data: dataUrl,
  alt: (theme) => new Float32Array(TONES[theme]),
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? SEED);
    const w = new Writer(n);
    const [ro, mi] = parse(ctx.data!);
    const core = n - Math.floor(n * DUST);
    const from = along(ro!, core, r);
    const to = along(mi!, core, r);
    // Rank-matched west to east so the stream keeps its order; the east leaves first.
    for (let k = 0; k < core; k++) {
      const [x, y] = from[k]!;
      const [tx, ty] = to[k]!;
      const west = k / core;
      w.put(x, y, gauss(r) * 0.05, (Math.floor(west * 3) + 0.5) / 3, 0.35 + r() * 0.45, MODE.TRAVEL, 1 - west, tx, ty, gauss(r) * 0.05);
    }
    // Static view (no spin or drag), so the range can reach the viewport edges from the right-hand region.
    softDust(w, r, n - w.i, 28, 28, -2, -8);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { roots };
