import { gauss, type Rand } from "../rand";
import { MODE, type Writer } from "../writer";

// Shared drawing kit for the detailed models (console, dashboard, circuit, system, merge, laptop).
export type V = [number, number, number];

export type Plane = (x: number, y: number, h?: number) => V;
export type Prim = { wgt: number; put: () => void };
// Lines are weighted by length, fills by area, so density (and white-out) stays even across sizes.
export const LINE = 0.05;

export function draw(w: Writer, r: Rand, prims: Prim[], n: number) {
  const tot = prims.reduce((s, p) => s + p.wgt, 0);
  for (const p of prims) for (let k = Math.round((n * p.wgt) / tot); k > 0 && w.i < n; k--) p.put();
  while (w.i < n) prims[Math.floor(r() * prims.length)]!.put();
}

export function kit(w: Writer, r: Rand, P: Plane, out: Prim[]) {
  const j = () => gauss(r) * 0.006;
  const seg = (x0: number, y0: number, x1: number, y1: number, hue: number, b: number, d = 1, h = 0) =>
    out.push({ wgt: Math.hypot(x1 - x0, y1 - y0) * LINE * d, put: () => { const s = r(), p = P(x0 + (x1 - x0) * s + j(), y0 + (y1 - y0) * s + j(), h); w.put(p[0], p[1], p[2], hue, b + r() * 0.08); } });
  const box = (x0: number, y0: number, x1: number, y1: number, hue: number, b: number, d = 1, h = 0) => {
    seg(x0, y0, x1, y0, hue, b, d, h); seg(x1, y0, x1, y1, hue, b, d, h); seg(x1, y1, x0, y1, hue, b, d, h); seg(x0, y1, x0, y0, hue, b, d, h);
  };
  const fill = (x0: number, y0: number, x1: number, y1: number, hue: number, b: number, d = 1, mode = 0, h = 0) =>
    out.push({ wgt: Math.abs((x1 - x0) * (y1 - y0)) * d, put: () => { const p = P(x0 + (x1 - x0) * r(), y0 + (y1 - y0) * r(), h); w.put(p[0], p[1], p[2], hue, b + r() * 0.08, mode, r()); } });
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number, hue: number, b: number, d = 1, h = 0) =>
    out.push({ wgt: rad * Math.abs(a1 - a0) * LINE * d, put: () => { const a = a0 + (a1 - a0) * r(), p = P(cx + Math.cos(a) * rad + j(), cy + Math.sin(a) * rad + j(), h); w.put(p[0], p[1], p[2], hue, b + r() * 0.08); } });
  const disc = (cx: number, cy: number, rad: number, hue: number, b: number, d = 1, mode = 0, h = 0) =>
    out.push({ wgt: Math.PI * rad * rad * d, put: () => { const a = r() * 6.283, q = rad * Math.sqrt(r()), p = P(cx + Math.cos(a) * q, cy + Math.sin(a) * q, h); w.put(p[0], p[1], p[2], hue, b + r() * 0.08, mode, r()); } });
  const flow = (a: V, b: V, hue: number, br: number, wgt: number) =>
    out.push({ wgt, put: () => { const g = () => gauss(r) * 0.03; w.put(a[0] + g(), a[1] + g(), a[2] + g(), hue, br, MODE.FLOW, r(), b[0] + g(), b[1] + g(), b[2] + g()); } });
  const tick = (cx: number, cy: number, sz: number, hue: number, b: number, d = 3, h = 0) => {
    seg(cx - sz, cy, cx - sz * 0.35, cy - sz * 0.65, hue, b, d, h); seg(cx - sz * 0.35, cy - sz * 0.65, cx + sz, cy + sz * 0.75, hue, b, d, h);
  };
  // Text as short dashes with word gaps, the way the mosaic's cards read.
  const text = (x0: number, y: number, len: number, hue: number, b: number, d = 2.4, hgt = 0.045) => {
    let x = x0;
    while (x < x0 + len - 0.05) { const wl = Math.min(0.08 + r() * 0.28, x0 + len - x); fill(x, y - hgt / 2, x + wl, y + hgt / 2, hue, b, d); x += wl + 0.06; }
  };
  return { seg, box, fill, arc, disc, flow, tick, text };
}

export const plane = (ox: number, oy: number, oz: number, rotY = 0): Plane => (x, y, h = 0) => [ox + x * Math.cos(rotY) + h * Math.sin(rotY), oy + y, oz - x * Math.sin(rotY) + h * Math.cos(rotY)];

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A plane through o spanned by unit vectors ux, uy; h steps along their normal. */
export const frame = (o: V, ux: V, uy: V): Plane => {
  const nz = cross(ux, uy);
  return (x, y, h = 0) => [o[0] + ux[0] * x + uy[0] * y + nz[0] * h, o[1] + ux[1] * x + uy[1] * y + nz[1] * h, o[2] + ux[2] * x + uy[2] * y + nz[2] * h];
};

/** Free 3D strokes: lines, circles about a centre with axes u and v, box edges, blobs and flows. */
export function kit3(w: Writer, r: Rand, out: Prim[]) {
  const line = (a: V, b: V, hue: number, br: number, d = 1, mode = 0) =>
    out.push({ wgt: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * LINE * d, put: () => { const s = r(), g = () => gauss(r) * 0.006; w.put(a[0] + (b[0] - a[0]) * s + g(), a[1] + (b[1] - a[1]) * s + g(), a[2] + (b[2] - a[2]) * s + g(), hue, br + r() * 0.08, mode, r()); } });
  const ring = (c: V, u: V, v: V, rad: number, hue: number, br: number, d = 1, a0 = 0, a1 = Math.PI * 2) =>
    out.push({ wgt: rad * Math.abs(a1 - a0) * LINE * d, put: () => { const a = a0 + (a1 - a0) * r(), q = rad + gauss(r) * 0.006, cs = Math.cos(a) * q, sn = Math.sin(a) * q; w.put(c[0] + u[0] * cs + v[0] * sn, c[1] + u[1] * cs + v[1] * sn, c[2] + u[2] * cs + v[2] * sn, hue, br + r() * 0.08); } });
  // The 12 edges of an axis-aligned box with half-sizes s.
  const cube = (c: V, s: V, hue: number, br: number, d = 1) => {
    const P = (i: number, j: number, k: number): V => [c[0] + s[0] * i, c[1] + s[1] * j, c[2] + s[2] * k];
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      line(P(-1, a, b), P(1, a, b), hue, br, d); line(P(a, -1, b), P(a, 1, b), hue, br, d); line(P(a, b, -1), P(a, b, 1), hue, br, d);
    }
  };
  const blob = (c: V, rad: number, hue: number, br: number, wgt: number, mode = 0) =>
    out.push({ wgt, put: () => { const g = () => gauss(r) * rad; w.put(c[0] + g(), c[1] + g(), c[2] + g(), hue, br + r() * 0.1, mode, r()); } });
  const flow = (a: V, b: V, hue: number, br: number, wgt: number, spread = 0.03) =>
    out.push({ wgt, put: () => { const g = () => gauss(r) * spread; w.put(a[0] + g(), a[1] + g(), a[2] + g(), hue, br, MODE.FLOW, r(), b[0] + g(), b[1] + g(), b[2] + g()); } });
  return { line, ring, cube, blob, flow };
}
