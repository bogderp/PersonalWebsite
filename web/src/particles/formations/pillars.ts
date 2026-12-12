import type { FormationId } from "../ids";
import type { FormationDef } from "../types";
import { pageDust } from "./dust";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";

type V = [number, number, number];

// One seed per shape, so each focus is its own fixed figure.
const SEEDS = [14, 12, 13] as const;

// Five stacked layers, each a thin plate of points, joined by sparse risers at the corners.
function stack(w: Writer, r: Rand, n: number) {
  const layers = 4;
  const plate = Math.floor(n * 0.82);
  for (let k = 0; k < plate; k++) {
    const x = (r() * 2 - 1) * 3.2;
    const z = (r() * 2 - 1) * 1.7;
    const rim = Math.max(Math.abs(x) / 3.2, Math.abs(z) / 1.7) > 0.9;
    if (!rim && r() < 0.9) { k--; continue; }
    const l = k % layers;
    w.put(x, 0.3 + l * 1.15 + gauss(r) * 0.015, z, 0.55 + l * 0.08, 0.35 + 0.1 * l, MODE.SHIMMER);
  }
  while (w.i < n) {
    const l = Math.floor(r() * (layers - 1));
    w.put(r() < 0.5 ? -3.2 : 3.2, 0.3 + (l + r()) * 1.15, r() < 0.5 ? -1.7 : 1.7, 0.3, 0.7);
  }
}

// A cubic lattice that gets denser toward its base, like a foundation.
function lattice(w: Writer, r: Rand, n: number) {
  const nx = 6, ny = 3, nz = 4;
  const at = (i: number, j: number, k: number): V => [(i - (nx - 1) / 2) * 1.35 + 0.67, -3.1 + j * 0.5 * (1 + j * 0.3), (k - (nz - 1) / 2) * 0.9 + 0.45];
  const lines: [V, V][] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++) {
        if (i + 1 < nx) lines.push([at(i, j, k), at(i + 1, j, k)]);
        if (j + 1 < ny) lines.push([at(i, j, k), at(i, j + 1, k)]);
        if (k + 1 < nz) lines.push([at(i, j, k), at(i, j, k + 1)]);
      }
  const nodes = Math.floor(n * 0.25);
  for (let k = 0; k < n - nodes; k++) {
    const [a, b] = lines[Math.floor(r() * lines.length)]!;
    const s = r();
    w.put(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, 0.35 + a[1] * 0.02, 0.3 + r() * 0.2);
  }
  while (w.i < n) {
    const c = at(Math.floor(r() * nx), Math.floor(r() * ny), Math.floor(r() * nz));
    w.put(c[0] + gauss(r) * 0.05, c[1] + gauss(r) * 0.05, c[2] + gauss(r) * 0.05, 0.1, 0.85);
  }
}

// An agent run as a trace waterfall: Nested spans as glass bars, time flowing along each,
// a green tick at the end of every span that passed its eval.
function waterfall(w: Writer, r: Rand, n: number) {
  const spans: { t0: number; t1: number; d: number }[] = [];
  const split = (t0: number, t1: number, d: number) => {
    spans.push({ t0, t1, d });
    if (d >= 3 || spans.length > 15) return;
    const kids = 2 + Math.floor(r() * 2);
    let t = t0 + (t1 - t0) * 0.04;
    for (let k = 0; k < kids && spans.length < 16; k++) {
      const len = ((t1 - t0) * (0.7 + r() * 0.4)) / kids;
      const end = Math.min(t1 - (t1 - t0) * 0.02, t + len);
      if (end - t > 0.03) split(t, end, d + 1);
      t = end + (t1 - t0) * 0.02;
    }
  };
  split(0, 1, 0);
  const X = (t: number) => -3.3 + t * 6.6;
  const rowY = (i: number) => 2.9 - i * (5.8 / Math.max(1, spans.length - 1));
  // Points scale with span length: an even split packs the short leaf bars until they saturate white.
  const total = spans.reduce((s, e) => s + e.t1 - e.t0, 0);
  spans.forEach((e, i) => {
    const y = rowY(i), x0 = X(e.t0), x1 = X(e.t1), hue = 0.05 + (e.d / 3) * 0.35;
    const per = Math.floor((n * 0.9 * (e.t1 - e.t0)) / total);
    for (let k = 0; k < per; k++) {
      const s = r();
      const x = x0 + (x1 - x0) * s;
      if (r() < 0.3) w.put(x0, y + (r() - 0.5) * 0.16, (r() - 0.5) * 0.4, hue, 0.45, MODE.FLOW, r(), x1, y + (r() - 0.5) * 0.16, (r() - 0.5) * 0.4);
      else {
        // Bar outline: top and bottom edges plus the end caps, so each bar reads crisp, not a blob.
        const edge = r();
        const yy = edge < 0.4 ? y + 0.1 : edge < 0.8 ? y - 0.1 : y + (r() - 0.5) * 0.2;
        const xx = edge < 0.8 ? x : r() < 0.5 ? x0 : x1;
        w.put(xx, yy + gauss(r) * 0.006, (r() - 0.5) * 0.4, hue, 0.3, MODE.SHIMMER);
      }
    }
  });
  // Ticks: a small check mark just past each span's end.
  while (w.i < n) {
    const i = Math.floor(r() * spans.length), e = spans[i]!;
    const cx = X(e.t1) + 0.22, cy = rowY(i);
    const s = r();
    const [ax, ay, bx, by] = s < 0.35 ? [-0.09, 0, -0.03, -0.07] : [-0.03, -0.07, 0.1, 0.09];
    const u = r();
    w.put(cx + ax + (bx - ax) * u, cy + ay + (by - ay) * u, gauss(r) * 0.02, 1, 0.45);
  }
}

const SHAPES = [waterfall, stack, lattice];

const pillars: FormationDef = {
  view: { w: 8, h: 7, spin: 0.06, tilt: 0.06, pitch: 0.12, drag: false, swing: 0 },
  build(n, ctx) {
    const k = Math.min(SHAPES.length, Math.max(1, ctx.focus ?? 1)) - 1;
    const r = mulberry(SEEDS[k]!);
    const w = new Writer(n);
    SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
    pageDust(w, r, n - w.i);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { pillars };
