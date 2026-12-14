import { SKY_BOUNDS as B } from "./sky-protocol";

// Eases a value that sits `over` metres inside a soft zone back out; stronger the deeper it is.
const ease = (over: number, dt: number) => over * (1 - Math.exp(-dt * (1.5 + over / 60)));

function axis(v: number, lo: number, hi: number, soft: number, dt: number): number {
  let r = v;
  if (r > hi - soft) r -= ease(r - (hi - soft), dt);
  else if (r < lo + soft) r += ease(lo + soft - r, dt);
  return Math.min(hi, Math.max(lo, r));
}

/** Pulls a pilot position back from the soft zone, then hard-clamps it to the box; non-finite input counts as 0. */
export function pushBack(e: number, n: number, h: number, dt: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const fin = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
  out[0] = axis(fin(e, 0), B.e[0], B.e[1], B.soft, d);
  out[1] = axis(fin(n, 0), B.n[0], B.n[1], B.soft, d);
  const hh = fin(h, 0);
  out[2] = Math.min(B.ceiling, Math.max(0, hh > B.softCeiling ? hh - ease(hh - B.softCeiling, d) : hh));
  return out;
}

/** First point along the sight line p + t·d (t ≥ 0) clear of the soft zone; p itself when already in or the line misses.
 *  Unlike pushBack's per-axis clamp, sliding along the view keeps whatever the camera frames in frame. */
export function enterAlong(e: number, n: number, h: number, d: readonly [number, number, number], out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const p = [e, n, h], lo = [B.e[0] + B.soft, B.n[0] + B.soft, 2], hi = [B.e[1] - B.soft, B.n[1] - B.soft, B.softCeiling];
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]!) < 1e-9) {
      if (p[i]! < lo[i]! || p[i]! > hi[i]!) t0 = Infinity;
      continue;
    }
    const a = (lo[i]! - p[i]!) / d[i]!, b = (hi[i]! - p[i]!) / d[i]!;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  const t = Number.isFinite(t0) && t0 <= t1 ? t0 : 0;
  for (let i = 0; i < 3; i++) out[i] = p[i]! + d[i]! * t;
  return out;
}
