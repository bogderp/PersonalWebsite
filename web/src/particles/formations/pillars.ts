import type { FormationId } from "../ids";
import type { FormationDef } from "../types";
import { pageDust } from "./dust";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";

type V = [number, number, number];

// One seed per shape, so each focus is its own fixed figure.
const SEEDS = [11, 12, 13, 14, 15, 16] as const;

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

// Spike (owner hated the tree): a trace waterfall. Nested spans as glass bars, time flowing along each,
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

// Spike: an eval scorecard. A tilted grid of test cases, mostly passing; the brightest cells trace a check mark.
function scorecard(w: Writer, r: Rand, n: number) {
  const cols = 14, rows = 10, cw = 6.6 / cols, ch = 5.6 / rows;
  const tick = (c: number, rw: number) => {
    const x = c / (cols - 1), y = rw / (rows - 1);
    const d1 = Math.abs(y - (0.55 - (x - 0.1) * 1.1)) * (x <= 0.38 && x >= 0.08 ? 1 : 9);
    const d2 = Math.abs(y - (0.25 + (x - 0.38) * 1.25)) * (x >= 0.36 && x <= 0.95 ? 1 : 9);
    return Math.min(d1, d2) < 0.07;
  };
  const fail = new Set<number>();
  for (let k = 0; k < 9; k++) fail.add(Math.floor(r() * cols * rows));
  const ticks: number[] = [];
  for (let k = 0; k < cols * rows; k++) if (tick(k % cols, Math.floor(k / cols))) ticks.push(k);
  for (let k = 0; !w.full && w.i < n; k++) {
    // A third of the points go to the tick cells so the check mark carries the figure.
    const id = r() < 0.35 ? ticks[Math.floor(r() * ticks.length)]! : Math.floor(r() * cols * rows);
    const c = id % cols, rw = Math.floor(id / cols);
    const on = tick(c, rw), bad = !on && fail.has(rw * cols + c);
    const x0 = -3.3 + c * cw, y0 = -2.8 + rw * ch, z = (rw - rows / 2) * 0.12;
    // Cell outline with an inset: points on the square's perimeter read as tiles at any density.
    const t = r() * 4, g = 0.1;
    const side = Math.floor(t), f = t - side;
    const px = side === 0 ? f : side === 1 ? 1 : side === 2 ? 1 - f : 0;
    const py = side === 0 ? 0 : side === 1 ? f : side === 2 ? 1 : 1 - f;
    const fill = on && r() < 0.7;
    const x = x0 + cw * (g + (1 - 2 * g) * (fill ? r() : px)), y = y0 + ch * (g + (1 - 2 * g) * (fill ? r() : py));
    w.put(x, y, z + gauss(r) * 0.01, bad ? 0 : on ? 1 : 0.7, on ? 0.5 : bad ? 0.45 : 0.26, on ? 0 : MODE.SHIMMER);
  }
}

// Spike: one agent run as a ribbon of steps looping through eval gates (green rings) it has to pass.
function ribbon(w: Writer, r: Rand, n: number) {
  const P = (t: number): V => {
    const a = t * Math.PI * 2;
    return [3.0 * Math.sin(a) * (0.8 + 0.2 * Math.cos(3 * a)), 2.4 * Math.sin(2 * a), 1.4 * Math.cos(a)];
  };
  const gates = 7;
  const ring = Math.floor(n * 0.28);
  for (let k = 0; k < n - ring; k++) {
    const t = r(), dt = 0.004 + r() * 0.01;
    const a = P(t), b = P(t + dt);
    const j = (): number => gauss(r) * 0.05;
    w.put(a[0] + j(), a[1] + j(), a[2] + j(), 0.05 + 0.25 * t, 0.32, MODE.FLOW, r(), b[0] + j(), b[1] + j(), b[2] + j());
  }
  while (w.i < n) {
    const g = Math.floor(r() * gates), t = (g + 0.5) / gates;
    const c = P(t), d = P(t + 0.002);
    const tx = d[0] - c[0], ty = d[1] - c[1], tz = d[2] - c[2], tl = Math.hypot(tx, ty, tz);
    const T: V = [tx / tl, ty / tl, tz / tl];
    // Any vector not parallel to T builds the ring's plane.
    const up: V = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u: V = [T[1] * up[2] - T[2] * up[1], T[2] * up[0] - T[0] * up[2], T[0] * up[1] - T[1] * up[0]];
    const ul = Math.hypot(...u);
    const v: V = [T[1] * u[2] - T[2] * u[1], T[2] * u[0] - T[0] * u[2], T[0] * u[1] - T[1] * u[0]];
    const th = r() * Math.PI * 2, rr = 0.42 + gauss(r) * 0.01;
    const cu = (Math.cos(th) * rr) / ul, sv = (Math.sin(th) * rr) / ul;
    w.put(c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv, 1, 0.35, MODE.SHIMMER);
  }
}

const SHAPES = [tree, stack, lattice, waterfall, scorecard, ribbon];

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
