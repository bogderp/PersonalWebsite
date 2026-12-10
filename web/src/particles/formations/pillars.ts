import type { FormationId } from "../ids";
import type { FormationDef } from "../types";
import { gauss, MODE, mulberry, Writer, type Rand } from "../writer";

type V = [number, number, number];

// One seed per shape, so each focus is its own fixed figure.
const SEEDS = [11, 12, 13] as const;

function branch(w: Writer, r: Rand, a: V, b: V, hue: number, count: number) {
  for (let k = 0; k < count; k++) {
    const s = r();
    if (r() < 0.25) w.put(a[0], a[1], a[2], hue, 0.8, MODE.FLOW, r(), b[0], b[1], b[2]);
    else w.put(a[0] + (b[0] - a[0]) * s + gauss(r) * 0.012, a[1] + (b[1] - a[1]) * s + gauss(r) * 0.012, a[2] + (b[2] - a[2]) * s + gauss(r) * 0.012, hue, 0.55);
  }
}

// A branching tree of agents: a root that splits into sub-agents, each with its own children.
function tree(w: Writer, r: Rand, n: number) {
  const segs: { a: V; b: V; d: number }[] = [];
  const grow = (a: V, ang: number, tilt: number, len: number, d: number) => {
    const b: V = [a[0] + Math.sin(ang) * len * Math.cos(tilt), a[1] + Math.cos(ang) * len, a[2] + Math.sin(tilt) * len];
    segs.push({ a, b, d });
    if (d >= 4) return;
    grow(b, ang - 0.4, tilt + 0.35, len * 0.72, d + 1);
    grow(b, ang + 0.4, tilt - 0.35, len * 0.72, d + 1);
  };
  grow([0, -3.1, 0], 0, 0, 1.55, 0);
  const per = Math.floor(n * 0.62);
  const weight = (d: number) => 1 / (1 + d * 0.45);
  const total = segs.reduce((s, e) => s + weight(e.d), 0);
  for (const e of segs) branch(w, r, e.a, e.b, 0.08 + e.d * 0.14, Math.round((per * weight(e.d)) / total));
  const leaves = segs.filter((e) => e.d === 4);
  for (let k = 0; !w.full && w.i < n; k++) {
    const e = leaves[k % leaves.length]!;
    const th = r() * 6.283, ph = Math.acos(2 * r() - 1), rr = 0.16;
    w.put(e.b[0] + rr * Math.sin(ph) * Math.cos(th), e.b[1] + rr * Math.cos(ph), e.b[2] + rr * Math.sin(ph) * Math.sin(th), 0.6, 0.9);
  }
}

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

const SHAPES = [tree, stack, lattice];

const pillars: FormationDef = {
  view: { w: 8, h: 7, spin: 0.06, tilt: 0.06, pitch: 0.12, drag: true, swing: 0 },
  build(n, ctx) {
    const k = Math.min(3, Math.max(1, ctx.focus ?? 1)) - 1;
    const r = mulberry(SEEDS[k]!);
    const w = new Writer(n);
    SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
    while (!w.full) w.put((r() * 2 - 1) * 5.8, (r() * 2 - 1) * 5, -1 - r() * 4, r(), 0.05 + r() * r() * 0.35);
    return w.finish();
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { pillars };
