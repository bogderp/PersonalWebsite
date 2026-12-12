import type { FormationId } from "../ids";
import type { FormationDef } from "../types";
import { pageDust } from "./dust";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";

type V = [number, number, number];

// One seed per shape, so each focus is its own fixed figure.
const SEEDS = [14, 12, 13, 15, 16, 17] as const;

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


// ---- spikes (owner wants a detailed model, Popular Pays mosaic level): console, dashboard, circuit ----

type Plane = (x: number, y: number, h?: number) => V;
type Prim = { wgt: number; put: () => void };
// Lines are weighted by length, fills by area, so density (and white-out) stays even across sizes.
const LINE = 0.05;

function draw(w: Writer, r: Rand, prims: Prim[], n: number) {
  const tot = prims.reduce((s, p) => s + p.wgt, 0);
  for (const p of prims) for (let k = Math.round((n * p.wgt) / tot); k > 0 && w.i < n; k--) p.put();
  while (w.i < n) prims[Math.floor(r() * prims.length)]!.put();
}

function kit(w: Writer, r: Rand, P: Plane, out: Prim[]) {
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

const plane = (ox: number, oy: number, oz: number, rotY = 0): Plane => (x, y, h = 0) => [ox + x * Math.cos(rotY) + h * Math.sin(rotY), oy + y, oz - x * Math.sin(rotY) + h * Math.cos(rotY)];

// A lead agent's terminal in front, three worker sessions behind it; tasks flow up, checked results flow down.
function consoleWall(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const win = (P: Plane, W: number, H: number, lead: boolean) => {
    const k = kit(w, r, P, out);
    k.box(-W / 2, -H / 2, W / 2, H / 2, 0.35, 0.42);
    k.seg(-W / 2, H / 2 - 0.26, W / 2, H / 2 - 0.26, 0.35, 0.3);
    [0, 0.15, 1].forEach((hue, i) => k.disc(-W / 2 + 0.16 + i * 0.15, H / 2 - 0.13, 0.045, hue, 0.55, 4));
    k.text(-0.4, H / 2 - 0.13, 0.8, 0.4, 0.3);
    let y = H / 2 - 0.48;
    if (lead) {
      // The plan: a checklist, most items done.
      for (let i = 0; i < 5; i++, y -= 0.3) {
        const bx = -W / 2 + 0.22, done = i < 4;
        k.box(bx, y - 0.09, bx + 0.18, y + 0.09, done ? 1 : 0.35, done ? 0.55 : 0.35, 2);
        if (done) k.tick(bx + 0.09, y + 0.01, 0.07, 1, 0.75, 5);
        k.text(bx + 0.32, y, 0.6 + r() * 1.0, done ? 0.45 : 0.3, done ? 0.32 : 0.22);
      }
      k.seg(-0.05, H / 2 - 0.4, -0.05, -H / 2 + 0.45, 0.35, 0.2);
      for (let yy = H / 2 - 0.48; yy > -H / 2 + 0.6; yy -= 0.19) k.text(0.12 + (r() < 0.3 ? 0.2 : 0), yy, 0.5 + r() * (W / 2 - 0.9), 0.2, 0.26);
    } else {
      for (; y > -H / 2 + 0.45; y -= 0.17) {
        const kind = r(), ind = Math.floor(r() * 3) * 0.14;
        if (kind < 0.25) { k.fill(-W / 2 + 0.06, y - 0.07, W / 2 - 0.06, y + 0.07, 1, 0.1, 0.5); k.text(-W / 2 + 0.3 + ind, y, 0.3 + r() * (W - 1.0), 1, 0.4); }
        else if (kind < 0.33) { k.fill(-W / 2 + 0.06, y - 0.07, W / 2 - 0.06, y + 0.07, 0, 0.1, 0.5); k.text(-W / 2 + 0.3 + ind, y, 0.3 + r() * (W - 1.2), 0, 0.35); }
        else k.text(-W / 2 + 0.3 + ind, y, 0.2 + r() * (W - 0.9), 0.25 + r() * 0.2, 0.28);
      }
    }
    // Prompt line with a live cursor, and a pass badge in the corner.
    const py = -H / 2 + 0.22;
    k.seg(-W / 2 + 0.16, py + 0.06, -W / 2 + 0.24, py, 0.1, 0.6, 3); k.seg(-W / 2 + 0.24, py, -W / 2 + 0.16, py - 0.06, 0.1, 0.6, 3);
    k.fill(-W / 2 + 0.34, py - 0.07, -W / 2 + 0.42, py + 0.07, 0.1, 0.5, 3, MODE.SHIMMER);
    k.box(W / 2 - 0.62, py - 0.1, W / 2 - 0.14, py + 0.1, 1, 0.5, 2);
    k.tick(W / 2 - 0.5, py, 0.06, 1, 0.8, 5);
    k.text(W / 2 - 0.4, py, 0.2, 1, 0.45);
  };
  const lead = plane(0, -1.05, 0.7);
  win(lead, 4.6, 2.9, true);
  const workers = [-2.25, 0, 2.25].map((x, i) => ({ x, P: plane(x, 1.75, -0.9, [0.3, 0, -0.3][i]!) }));
  for (const wk of workers) win(wk.P, 2.05, 1.6, false);
  const k = kit(w, r, plane(0, 0, 0), out);
  for (const wk of workers) {
    const top = lead(wk.x * 0.6, 1.45), bot = wk.P(0, -0.8);
    k.flow(top, bot, 0.15, 0.45, 0.08);
    k.flow(bot, top, 1, 0.5, 0.06);
  }
  draw(w, r, out, n);
}

// An observability wall: six panels an engineer checks an agent with, tiled like the mosaic.
function dashboard(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const PW = 2.0, PH = 2.45, G = 0.2;
  const at = (c: number, rw: number) => { const cx = (c - 1) * (PW + G), cy = rw === 0 ? (PH + G) / 2 : -(PH + G) / 2; return plane(cx, cy, -0.09 * cx * cx, -cx * 0.09); };
  const panel = (c: number, rw: number, body: (k: ReturnType<typeof kit>) => void) => {
    const k = kit(w, r, at(c, rw), out);
    k.box(-PW / 2, -PH / 2, PW / 2, PH / 2, 0.35, 0.4);
    k.text(-PW / 2 + 0.15, PH / 2 - 0.17, 0.55 + r() * 0.3, 0.4, 0.38);
    k.disc(PW / 2 - 0.18, PH / 2 - 0.17, 0.05, 1, 0.6, 4);
    body(k);
  };
  // Trace: nested spans, each closed with a tick.
  panel(0, 0, (k) => {
    const spans = [[0, 1, 0], [0.04, 0.42, 1], [0.08, 0.22, 2], [0.24, 0.4, 2], [0.45, 0.94, 1], [0.48, 0.7, 2], [0.72, 0.9, 2], [0.74, 0.82, 3]] as const;
    spans.forEach(([a, b, d], i) => {
      const x0 = -0.85 + a * 1.45, x1 = -0.85 + b * 1.45, y = 0.72 - i * 0.24;
      k.fill(x0, y - 0.06, x1, y + 0.06, 0.05 + d * 0.12, 0.3, 1.2);
      k.tick(x1 + 0.1, y, 0.05, 1, 0.75, 5);
    });
  });
  // Latency: a noisy line over a faint area, under a dashed budget line.
  panel(1, 0, (k) => {
    k.seg(-0.8, -0.95, 0.85, -0.95, 0.35, 0.35); k.seg(-0.8, -0.95, -0.8, 0.8, 0.35, 0.35);
    let py = -0.3;
    for (let i = 0; i < 24; i++) {
      const x0 = -0.8 + (i / 24) * 1.65, x1 = -0.8 + ((i + 1) / 24) * 1.65, y = Math.max(-0.85, Math.min(0.35, py + gauss(r) * 0.18 - (py + 0.2) * 0.2));
      k.seg(x0, py, x1, y, 0.15, 0.6, 2.5);
      k.fill(x0, -0.95, x1, (py + y) / 2, 0.15, 0.1, 0.35);
      py = y;
    }
    for (let x = -0.8; x < 0.85; x += 0.16) k.seg(x, 0.5, x + 0.08, 0.5, 0, 0.45, 2);
  });
  // Eval score: a gauge most of the way round, a big tick in the middle.
  panel(2, 0, (k) => {
    const a0 = -Math.PI * 0.25, a1 = Math.PI * 1.25, hit = a1 - (a1 - a0) * 0.93;
    for (const rad of [0.66, 0.7, 0.74]) { k.arc(0, -0.1, rad, hit, a1, 1, 0.55, 2.5); k.arc(0, -0.1, rad, a0, hit, 0.35, 0.2, 2); }
    k.tick(0, -0.08, 0.3, 1, 0.8, 4);
    k.text(-0.35, -0.95, 0.7, 0.4, 0.3);
  });
  // Transcript: user and agent bubbles, one tool call in the middle.
  panel(0, 1, (k) => {
    let y = 0.75;
    for (let i = 0; i < 4; i++) {
      const me = i % 2 === 0, lines = me ? 1 : 2, h = 0.14 + lines * 0.13, x0 = me ? -0.15 : -0.85, x1 = me ? 0.85 : 0.5;
      k.box(x0, y - h, x1, y, me ? 0.1 : 0.35, 0.38, 1.4);
      for (let l = 0; l < lines; l++) k.text(x0 + 0.1, y - 0.12 - l * 0.13, x1 - x0 - 0.2 - r() * 0.3, me ? 0.1 : 0.4, 0.3);
      y -= h + 0.12;
      if (i === 1) { k.fill(-0.85, y - 0.2, 0.2, y, 1, 0.12, 0.6); k.text(-0.75, y - 0.1, 0.8, 1, 0.45); y -= 0.32; }
    }
  });
  // Pass grid: test cases, two failing.
  panel(1, 1, (k) => {
    const bad = new Set([13, 30]);
    for (let i = 0; i < 48; i++) {
      const c = i % 8, rw = Math.floor(i / 8), x = -0.84 + c * 0.215, y = 0.62 - rw * 0.27;
      k.fill(x, y - 0.18, x + 0.16, y, bad.has(i) ? 0 : 1, bad.has(i) ? 0.55 : 0.3, 1.2);
    }
  });
  // Cost per run: a histogram.
  panel(2, 1, (k) => {
    k.seg(-0.85, -0.95, 0.85, -0.95, 0.35, 0.35);
    const hs = [0.3, 0.55, 0.9, 1.35, 1.6, 1.4, 1.0, 0.7, 0.45, 0.25, 0.15];
    hs.forEach((hh, i) => { const x = -0.82 + i * 0.155; k.fill(x, -0.93, x + 0.11, -0.93 + hh, 0.05 + i * 0.03, 0.3, 1.1); });
  });
  draw(w, r, out, n);
}

// A circuit board leaning back: the agent chip in the middle, buses out to raised tool chips, pulses on the traces.
function circuit(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const t = 0.95, c = Math.cos(t), s = Math.sin(t);
  const S = 0.85;
  const P: Plane = (x, y, h = 0) => [x * S, (y * c + h * s) * S - 0.3, (-y * s + h * c) * S];
  const k = kit(w, r, P, out);
  const BW = 3.5, BH = 3.1;
  k.box(-BW, -BH, BW, BH, 0.35, 0.35);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { k.arc(x * (BW - 0.3), y * (BH - 0.3), 0.14, 0, 6.283, 0.35, 0.45, 2); }
  // Faint ground-plane dots so the board reads as a surface.
  for (let x = -BW + 0.25; x < BW; x += 0.25) for (let y = -BH + 0.25; y < BH; y += 0.25) k.disc(x, y, 0.012, 0.35, 0.18, 6);
  const chip = (cx: number, cy: number, W: number, H: number, ht: number, hue: number, pins: number) => {
    k.box(cx - W / 2, cy - H / 2, cx + W / 2, cy + H / 2, hue, 0.45, 1.5);
    k.box(cx - W / 2, cy - H / 2, cx + W / 2, cy + H / 2, hue, 0.5, 1.5, ht);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const pt = (h: number) => P(cx + (x * W) / 2, cy + (y * H) / 2, h);
      out.push({ wgt: ht * LINE * 1.5, put: () => { const a = pt(0), b = pt(ht), u = r(); w.put(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, hue, 0.45); } });
    }
    k.fill(cx - W / 2 + 0.08, cy - H / 2 + 0.08, cx + W / 2 - 0.08, cy + H / 2 - 0.08, hue, 0.12, 0.8, 0, ht);
    for (let i = 0; i < pins; i++) {
      const f = (i + 0.5) / pins - 0.5;
      k.seg(cx + f * W, cy - H / 2, cx + f * W, cy - H / 2 - 0.1, 0.4, 0.45, 2); k.seg(cx + f * W, cy + H / 2, cx + f * W, cy + H / 2 + 0.1, 0.4, 0.45, 2);
      k.seg(cx - W / 2, cy + f * H, cx - W / 2 - 0.1, cy + f * H, 0.4, 0.45, 2); k.seg(cx + W / 2, cy + f * H, cx + W / 2 + 0.1, cy + f * H, 0.4, 0.45, 2);
    }
  };
  chip(0, 0, 1.5, 1.5, 0.22, 0.1, 9);
  // The die: a small grid on top of the agent chip.
  for (let i = 0; i < 4; i++) for (let jj = 0; jj < 4; jj++) k.fill(-0.42 + i * 0.22, -0.42 + jj * 0.22, -0.28 + i * 0.22, -0.28 + jj * 0.22, 0.15, 0.32, 1.5, MODE.SHIMMER, 0.22);
  const tools = [[-2.5, 2.1], [0, 2.4], [2.5, 2.1], [2.6, -1.9], [0, -2.4], [-2.6, -1.9]] as const;
  tools.forEach(([tx, ty], i) => {
    chip(tx, ty, 0.9, 0.6, 0.15, 0.3, 4);
    const ok = i !== 4;
    k.disc(tx + 0.62, ty + 0.2, 0.07, ok ? 1 : 0, 0.85, 4, MODE.SHIMMER, 0.05);
    // A three-line bus: out from the agent chip, a 45° jog, then into the tool chip.
    const sx = Math.sign(tx) * 0.85 || 0, sy = Math.sign(ty) * 0.85;
    for (let b = -1; b <= 1; b++) {
      const o = b * 0.09;
      const a: [number, number] = tx === 0 ? [o, sy] : [sx, ty > 0 ? 0.4 + o : -0.4 + o];
      const m: [number, number] = tx === 0 ? [o, sy] : [tx - Math.sign(tx) * 0.9, a[1]];
      const e: [number, number] = tx === 0 ? [o, ty - Math.sign(ty) * 0.42] : [tx - Math.sign(tx) * 0.5 + o * 0, ty - Math.sign(ty) * 0.4 + o];
      k.seg(a[0], a[1], m[0], m[1], 0.3, 0.35, 1.6); k.seg(m[0], m[1], e[0], e[1], 0.3, 0.35, 1.6);
      k.arc(e[0], e[1], 0.035, 0, 6.283, 0.4, 0.55, 3);
      if (b === 0) { k.flow(P(a[0], a[1], 0.02), P(m[0], m[1], 0.02), ok ? 1 : 0.1, 0.6, 0.05); k.flow(P(m[0], m[1], 0.02), P(e[0], e[1], 0.02), ok ? 1 : 0.1, 0.6, 0.04); }
    }
  });
  draw(w, r, out, n);
}

const SHAPES = [waterfall, stack, lattice, consoleWall, dashboard, circuit];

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
