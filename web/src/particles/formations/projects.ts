import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";
import { pageDust } from "./dust";
import { draw, frame, kit, kit3, LINE, plane, type Prim, type V } from "./kit";
import { composite, GRID } from "./composite";
import { TRIO_LAYOUTS, TRIO_NAMES } from "./trio-layout";

// Side projects, focus 1 DMZ Tracker, 2 Homebridge PlayStation, 3 Amiibo Sync.
// Generic shapes only: no game, console or character marks (they belong to their publishers).
const SEEDS = [41, 42, 43] as const;
const X: V = [1, 0, 0], Y: V = [0, 1, 0], Z: V = [0, 0, 1];
type Kit = ReturnType<typeof kit>;

// A rounded rectangle: straight edges plus quarter arcs at the corners.
function rrect(k: Kit, x0: number, y0: number, x1: number, y1: number, rad: number, hue: number, b: number, d = 1, h = 0) {
  k.seg(x0 + rad, y0, x1 - rad, y0, hue, b, d, h); k.seg(x0 + rad, y1, x1 - rad, y1, hue, b, d, h);
  k.seg(x0, y0 + rad, x0, y1 - rad, hue, b, d, h); k.seg(x1, y0 + rad, x1, y1 - rad, hue, b, d, h);
  const q = Math.PI / 2;
  k.arc(x1 - rad, y1 - rad, rad, 0, q, hue, b, d, h); k.arc(x0 + rad, y1 - rad, rad, q, 2 * q, hue, b, d, h);
  k.arc(x0 + rad, y0 + rad, rad, 2 * q, 3 * q, hue, b, d, h); k.arc(x1 - rad, y0 + rad, rad, 3 * q, 4 * q, hue, b, d, h);
}

const bez = (a: V, c: V, b: V, t: number): V => {
  const s = 1 - t;
  return [s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1], s * s * a[2] + 2 * s * t * c[2] + t * t * b[2]];
};

// A dashed quadratic curve from a to b bowed through c, with comets riding it in short hops.
function link(w: Writer, r: Rand, out: Prim[], a: V, c: V, b: V, hue: number, br: number, flowWgt: number, dashes = 18) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 1.15;
  out.push({ wgt: len * LINE * 1.8, put: () => {
    const t = (Math.floor(r() * dashes) + r() * 0.55) / dashes, p = bez(a, c, b, t), g = () => gauss(r) * 0.006;
    w.put(p[0] + g(), p[1] + g(), p[2] + g(), hue, br + r() * 0.08);
  } });
  const k3 = kit3(w, r, out);
  for (let s = 0; s < 6; s++) k3.flow(bez(a, c, b, s / 6), bez(a, c, b, (s + 1) / 6), hue, br + 0.1, flowWgt * 0.5, 0.012);
}

// An eye that reads the screen: almond lids, an iris ring and a glinting pupil.
function eye(k: Kit, cx: number, cy: number, sz: number, hue: number) {
  const a = 0.85, rad = sz / Math.sin(a), off = rad * Math.cos(a);
  k.arc(cx, cy - off, rad, Math.PI / 2 - a, Math.PI / 2 + a, hue, 0.7, 3);
  k.arc(cx, cy + off, rad, -Math.PI / 2 - a, -Math.PI / 2 + a, hue, 0.7, 3);
  k.arc(cx, cy, sz * 0.42, 0, 6.283, hue, 0.65, 3);
  k.disc(cx, cy, sz * 0.2, hue, 0.9, 5, MODE.SHIMMER);
}

// Focus 1: a planner board. A tactical grid map with a dotted route and waypoints, a stash grid
// beside it, and a small monitor whose eye reads a game window and sends the loot to the stash.
function planner(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  const MP = plane(-1.15, 0.4, 0, 0.22), m = kit(w, r, MP, out);
  const MW = 2.2, MH = 1.75;
  m.box(-MW, -MH, MW, MH, 0.35, 0.45, 1.6);
  m.seg(-MW, MH - 0.3, MW, MH - 0.3, 0.35, 0.3);
  m.text(-MW + 0.15, MH - 0.15, 1.2, 0.4, 0.35);
  m.text(MW - 0.9, MH - 0.15, 0.75, 0.2, 0.3);
  const top = MH - 0.3;
  for (let x = -MW + 0.44; x < MW - 0.01; x += 0.44) m.seg(x, -MH, x, top, 0.35, 0.13, 0.7);
  for (let y = -MH + 0.44; y < top - 0.01; y += 0.44) m.seg(-MW, y, MW, y, 0.35, 0.13, 0.7);
  // Terrain: two hills as faint contour rings, and a road.
  for (const [cx, cy, rs] of [[-1.1, 0.55, [0.25, 0.45, 0.65]], [1.05, -0.75, [0.2, 0.38]]] as const)
    for (const rad of rs) m.arc(cx, cy, rad, 0, 6.283, 0.35, 0.2, 1);
  const road: [number, number][] = [[-MW, -0.4], [-0.9, -0.55], [-0.2, -0.1], [0.6, 0.3], [MW, 0.15]];
  for (let i = 0; i < road.length - 1; i++) m.seg(road[i]![0], road[i]![1], road[i + 1]![0], road[i + 1]![1], 0.35, 0.22, 1.6);
  // The route: dotted legs between waypoints, comets running along it.
  const way: [number, number][] = [[-1.75, -1.25], [-0.95, -0.35], [-1.45, 0.75], [0.1, 1.0], [0.75, 0.05], [1.65, 0.85]];
  for (let i = 0; i < way.length - 1; i++) {
    const [x0, y0] = way[i]!, [x1, y1] = way[i + 1]!, L = Math.hypot(x1 - x0, y1 - y0);
    for (let s = 0.1; s < L; s += 0.13) m.disc(x0 + ((x1 - x0) * s) / L, y0 + ((y1 - y0) * s) / L, 0.026, 1, 0.7, 6);
    k3.flow(MP(x0, y0, 0.02), MP(x1, y1, 0.02), 1, 0.7, 0.05, 0.02);
  }
  way.slice(1, -1).forEach(([x, y]) => {
    const s = 0.13;
    m.seg(x - s, y, x, y + s, 0.1, 0.7, 3); m.seg(x, y + s, x + s, y, 0.1, 0.7, 3);
    m.seg(x + s, y, x, y - s, 0.1, 0.7, 3); m.seg(x, y - s, x - s, y, 0.1, 0.7, 3);
    m.disc(x, y, 0.035, 0.1, 0.8, 5);
  });
  const [sx, sy] = way[0]!, [ex, ey] = way[way.length - 1]!;
  m.disc(sx, sy, 0.09, 1, 0.75, 4);
  for (const rad of [0.14, 0.24]) m.arc(ex, ey, rad, 0, 6.283, 0, 0.75, 3);
  m.disc(ex, ey, 0.06, 0, 0.9, 5, MODE.SHIMMER);
  for (let i = 0; i < 3; i++) { m.disc(-MW + 0.25, -MH + 0.25 + i * 0.2, 0.04, [1, 0.1, 0][i]!, 0.6, 4); m.text(-MW + 0.38, -MH + 0.25 + i * 0.2, 0.5, 0.3, 0.28); }

  // Stash: a grid of slots, items of a few sizes, the one being saved for picked out.
  const SP = plane(2.85, 0.8, -0.55, -0.38), s = kit(w, r, SP, out);
  const C = 0.3, cols = 5, rows = 7, sw = (cols * C) / 2, sh = (rows * C) / 2;
  s.box(-sw - 0.12, -sh - 0.12, sw + 0.12, sh + 0.45, 0.6, 0.45, 1.6);
  s.text(-sw, sh + 0.24, 0.8, 0.4, 0.35);
  s.disc(sw - 0.05, sh + 0.24, 0.05, 1, 0.6, 4);
  for (let c = 0; c <= cols; c++) s.seg(-sw + c * C, -sh, -sw + c * C, sh, 0.6, 0.16, 0.8);
  for (let rw = 0; rw <= rows; rw++) s.seg(-sw, -sh + rw * C, sw, -sh + rw * C, 0.6, 0.16, 0.8);
  const items: [number, number, number, number, number][] = [[0, 0, 2, 1, 0.55], [2, 0, 1, 2, 0.7], [3, 0, 2, 2, 0.45], [0, 1, 1, 1, 0.8], [1, 1, 1, 2, 0.6],
    [0, 3, 3, 1, 0.5], [3, 2, 1, 1, 0.9], [4, 3, 1, 2, 0.65], [0, 4, 2, 2, 0.75], [2, 5, 2, 1, 0.55], [1, 6, 1, 1, 0.85]];
  for (const [c, rw, cw, ch, hue] of items) {
    const x0 = -sw + c * C + 0.04, y1 = sh - rw * C - 0.04, x1 = x0 + cw * C - 0.08, y0 = y1 - ch * C + 0.08;
    s.fill(x0, y0, x1, y1, hue, 0.22, 0.9);
    s.box(x0, y0, x1, y1, hue, 0.5, 1.6);
  }
  const goal = items[1]!, gx = -sw + goal[0] * C + 0.04, gy = sh - goal[1] * C - 0.04;
  s.box(gx - 0.05, gy - goal[3] * C + 0.03, gx + goal[2] * C - 0.03, gy + 0.05, 0.1, 0.85, 3);
  s.fill(gx, gy - goal[3] * C + 0.08, gx + goal[2] * C - 0.08, gy, 0.1, 0.4, 1.6, MODE.SHIMMER);

  // Monitor: a game window with loot rows under a scan line, and an eye on the bezel watching it.
  const DP = plane(2.35, -2.0, 0.75, -0.3), d = kit(w, r, DP, out);
  const DW = 1.05, DH = 0.68;
  d.box(-DW, -DH, DW, DH, 0.35, 0.5, 1.8);
  d.box(-DW + 0.08, -DH + 0.08, DW - 0.08, DH - 0.08, 0.35, 0.3, 1.2);
  d.seg(0, -DH, 0, -DH - 0.32, 0.35, 0.45, 2.5);
  d.seg(-0.4, -DH - 0.32, 0.4, -DH - 0.32, 0.35, 0.45, 2.5);
  const gw0 = -DW + 0.2, gw1 = DW - 0.2, gh0 = -DH + 0.16, gh1 = DH - 0.24;
  d.box(gw0, gh0, gw1, gh1, 1, 0.45, 1.6);
  d.seg(gw0, gh1 - 0.12, gw1, gh1 - 0.12, 1, 0.3);
  for (let i = 0; i < 3; i++) d.disc(gw1 - 0.08 - i * 0.08, gh1 - 0.06, 0.02, 1, 0.5, 4);
  d.box(gw1 - 0.38, gh1 - 0.45, gw1 - 0.06, gh1 - 0.17, 1, 0.35, 1.4);
  for (let i = 0; i < 4; i++) { const y = gh0 + 0.12 + i * 0.12; d.fill(gw0 + 0.08, y - 0.04, gw0 + 0.16, y + 0.04, 0.6, 0.5, 2); d.text(gw0 + 0.22, y, 0.35 + r() * 0.35, 0.6, 0.3); }
  d.fill(gw0 + 0.04, gh0 + 0.36, gw1 - 0.04, gh0 + 0.39, 0.1, 0.55, 4, MODE.SHIMMER);
  eye(d, 0, DH + 0.28, 0.32, 0.1);
  link(w, r, out, DP(gw1 - 0.1, gh0 + 0.3, 0.05), [3.6, -0.9, 0.2], SP(sw - 0.2, -sh + 0.2, 0.05), 0.6, 0.55, 0.05, 12);
  draw(w, r, out, n);
}

// The power glyph: a ring with a gap at the top and a bar through it.
function power(k: Kit, cx: number, cy: number, rad: number, hue: number, b: number, d = 3, h = 0) {
  k.arc(cx, cy, rad, Math.PI / 2 + 0.6, Math.PI * 2.5 - 0.6, hue, b, d, h);
  k.seg(cx, cy + rad * 0.15, cx, cy + rad * 1.15, hue, b, d, h);
}

// Focus 2: a generic upright console and a house with a phone in it, signal arcs between them for rest and wake.
function homeConsole(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  const fy = -2.35;
  // Floor under both, so the pair reads as one scene.
  const fl = kit(w, r, (x, y, h = 0): V => [x, fy + h, -y], out);
  fl.box(-3.6, -1.2, 3.7, 1.0, 0.35, 0.22, 1.2);
  // The console: a tall slab with a darker core, its side shells, vents and a status light.
  const cx = -2.35, ch = 1.6, cyc = fy + 0.22 + ch;
  k3.cube([cx, cyc, 0], [0.95, ch, 0.36], 0.35, 0.45, 1.7);
  k3.cube([cx, cyc, 0], [0.7, ch - 0.12, 0.42], 0.35, 0.25, 1.1);
  for (const dz of [-1, 1]) k3.ring([cx, fy + 0.11, 0], X, Z, 0.55, 0.35, 0.4, 2, dz > 0 ? 0 : Math.PI, dz > 0 ? Math.PI : 2 * Math.PI);
  k3.line([cx, fy + 0.11, 0], [cx, fy + 0.22, 0], 0.35, 0.4, 3);
  const F = kit(w, r, plane(cx, cyc, 0.37), out);
  for (let i = 0; i < 7; i++) F.seg(-0.6 + i * 0.08, -ch + 1.25, -0.6 + i * 0.08 + 0.2, -ch + 1.0, 0.35, 0.3, 1.5);
  F.seg(-0.55, -ch + 0.75, 0.15, -ch + 0.75, 0.35, 0.45, 2.5);
  F.disc(0.45, -ch + 0.45, 0.06, 1, 0.85, 5, MODE.SHIMMER);
  // Rest (a crescent, dim) and wake (the power glyph, lit) on the console's face; kept low so the trio copy above stays clear.
  const gy = ch - 0.45;
  F.arc(-0.42, gy, 0.2, Math.PI * 0.35, Math.PI * 1.65, 0.6, 0.45, 3);
  F.arc(-0.33, gy + 0.05, 0.155, Math.PI * 0.55, Math.PI * 1.45, 0.6, 0.35, 2.5);
  power(F, 0.38, gy - 0.02, 0.19, 1, 0.8);
  F.fill(-0.04, -ch + 0.15, 0.04, gy - 0.35, 1, 0.45, 1.8, MODE.SHIMMER);
  // The house: front and back walls under a pitched roof, door and window, joined in depth.
  const hx = 2.3, hz0 = 0.45, hz1 = -0.75, wy = fy, wh = 2.0, rp = 1.25;
  const wall = (z: number, b: number) => {
    const k = kit(w, r, plane(hx, wy, z), out);
    k.seg(-1.35, 0, 1.35, 0, 0.6, b, 1.6); k.seg(-1.35, 0, -1.35, wh, 0.6, b, 1.6); k.seg(1.35, 0, 1.35, wh, 0.6, b, 1.6);
    k.seg(-1.6, wh - 0.15, 0, wh + rp, 0.6, b, 1.8); k.seg(0, wh + rp, 1.6, wh - 0.15, 0.6, b, 1.8);
    return k;
  };
  const H = wall(hz0, 0.5);
  wall(hz1, 0.25);
  for (const [x, y] of [[-1.35, 0], [1.35, 0], [-1.35, wh], [1.35, wh], [0, wh + rp]] as const) k3.line([hx + x, wy + y, hz0], [hx + x, wy + y, hz1], 0.6, 0.3, 1.3);
  H.box(0.45, 0, 0.95, 1.05, 0.6, 0.45, 1.6);
  H.disc(0.85, 0.52, 0.03, 0.6, 0.6, 4);
  H.box(0.45, 1.35, 0.95, 1.75, 0.6, 0.4, 1.4);
  H.seg(0.7, 1.35, 0.7, 1.75, 0.6, 0.3); H.seg(0.45, 1.55, 0.95, 1.55, 0.6, 0.3);
  // The phone, in the house, with a few home tiles and one lit power tile.
  const PP = plane(hx - 0.45, wy + 1.05, hz0 + 0.15), p = kit(w, r, PP, out);
  const pw = 0.4, ph = 0.75;
  rrect(p, -pw, -ph, pw, ph, 0.1, 1, 0.65, 2.4);
  p.seg(-0.1, ph - 0.08, 0.1, ph - 0.08, 1, 0.5, 3);
  for (let i = 0; i < 6; i++) {
    const c = i % 2, rw = Math.floor(i / 2), x0 = -pw + 0.08 + c * 0.38, y1 = ph - 0.2 - rw * 0.4;
    p.box(x0, y1 - 0.32, x0 + 0.3, y1, i === 0 ? 1 : 0.6, i === 0 ? 0.7 : 0.35, 1.6);
    if (i === 0) { p.fill(x0 + 0.02, y1 - 0.3, x0 + 0.28, y1 - 0.02, 1, 0.22, 1.4, MODE.SHIMMER); power(p, x0 + 0.15, y1 - 0.18, 0.07, 1, 0.85, 4); }
    else p.text(x0 + 0.05, y1 - 0.24, 0.18, 0.6, 0.3);
  }
  // Signal arcs: rings off the phone toward the console, and back off the console's side.
  for (let a = 1; a <= 3; a++) {
    k3.ring(PP(-pw - 0.05, 0.25, 0), X, Y, 0.2 * a, 1, 0.68 - a * 0.1, 2.4, Math.PI - 0.55, Math.PI + 0.55);
    k3.ring([cx + 0.98, cyc + 0.9, 0.1], X, Y, 0.2 * a, 1, 0.62 - a * 0.1, 2.2, -0.55, 0.55);
  }
  const ph0: V = PP(-pw - 0.7, 0.25, 0), cn0: V = [cx + 1.7, cyc + 0.9, 0.1];
  link(w, r, out, ph0, [(ph0[0] + cn0[0]) / 2, cyc + 1.5, 0.4], cn0, 1, 0.6, 0.06, 14);
  link(w, r, out, cn0, [(ph0[0] + cn0[0]) / 2, cyc + 0.3, 0.3], ph0, 0.6, 0.5, 0.05, 14);
  draw(w, r, out, n);
}

// A small figure on a round base: generic, a pawn-like body under a round head.
function figure(w: Writer, r: Rand, out: Prim[], x: number, fy: number, z: number) {
  const k3 = kit3(w, r, out);
  const br = 0.62, bh = 0.2;
  for (const y of [fy, fy + bh]) k3.ring([x, y, z], X, Z, br, 0.1, 0.5, 2.2);
  for (const a of [0, 1, 2, 3, 4, 5]) { const c = Math.cos(a * 1.047), s = Math.sin(a * 1.047); k3.line([x + c * br, fy, z + s * br], [x + c * br, fy + bh, z + s * br], 0.1, 0.4, 2); }
  k3.ring([x, fy + bh + 0.01, z], X, Z, br * 0.6, 0.1, 0.25, 1.2);
  const b0 = fy + bh;
  // Body: stacked rings narrowing to the shoulders, then a round head of three great circles.
  for (const [t, rad] of [[0, 0.41], [0.45, 0.28], [1, 0.16]] as const) k3.ring([x, b0 + 0.08 + t * 0.95, z], X, Z, rad, 0.9, 0.5, 2);
  for (let a = 0; a < 6.28; a += 0.785) { const c = Math.cos(a), s = Math.sin(a); k3.line([x + c * 0.41, b0 + 0.08, z + s * 0.41], [x + c * 0.16, b0 + 1.03, z + s * 0.16], 0.9, 0.4, 1.6); }
  const hc: V = [x, b0 + 1.38, z];
  k3.ring(hc, X, Y, 0.3, 0.9, 0.6, 2.2); k3.ring(hc, Z, Y, 0.3, 0.9, 0.5, 2); k3.ring(hc, X, Z, 0.3, 0.9, 0.45, 2);
  for (const sx of [-1, 1]) { k3.line([x + sx * 0.2, b0 + 0.95, z], [x + sx * 0.55, b0 + 0.55, z + 0.1], 0.9, 0.5, 2.4); k3.blob([x + sx * 0.57, b0 + 0.52, z + 0.1], 0.03, 0.9, 0.6, 0.004); }
  // The tag inside the base glints: the figure is what the library holds.
  k3.blob([x, fy + bh * 0.5, z], 0.06, 1, 0.8, 0.006, MODE.SHIMMER);
}

// Focus 3: one figure, a laptop with the library's card grid, arcs out to a phone and a small handheld.
function library(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const fy = -2.15;
  figure(w, r, out, -3.15, fy, 0.5);
  // Laptop: deck with keys, screen hinged at the back.
  const yaw = 0.18, ux: V = [Math.cos(yaw), 0, -Math.sin(yaw)], back: V = [-Math.sin(yaw), 0, -Math.cos(yaw)];
  const BW = 3.3, BD = 1.9, o: V = [-0.15, fy, 0.25];
  const base = (x: number, y: number, h = 0): V => [o[0] + ux[0] * x + back[0] * y, o[1] + h, o[2] + ux[2] * x + back[2] * y];
  const bk = kit(w, r, base, out);
  bk.box(-BW / 2, -BD / 2, BW / 2, BD / 2, 0.15, 0.45, 1.6);
  for (let row = 0; row < 4; row++) {
    const y = BD / 2 - 0.25 - row * 0.19, cols = 11, kw = (BW - 0.5) / cols;
    for (let c = 0; c < cols; c++) { const x = -BW / 2 + 0.25 + c * kw; bk.box(x + 0.015, y - 0.07, x + kw - 0.015, y + 0.07, 0.2, 0.2, 0.8); }
  }
  bk.box(-0.5, -BD / 2 + 0.12, 0.5, -BD / 2 + 0.6, 0.15, 0.3, 1.2);
  const lean = 0.18, hinge = base(0, BD / 2), SH = 2.35;
  const su: V = [back[0] * Math.sin(lean), Math.cos(lean), back[2] * Math.sin(lean)];
  const S = frame(hinge, ux, su);
  const sk = kit(w, r, S, out);
  sk.box(-BW / 2, 0, BW / 2, SH, 0.15, 0.5, 1.7);
  const t = SH - 0.12, l = -BW / 2 + 0.12, rt = BW / 2 - 0.12;
  sk.box(l, 0.12, rt, t, 0.15, 0.3, 1.2);
  sk.seg(l, t - 0.2, rt, t - 0.2, 0.15, 0.3);
  [0, 0.5, 1].forEach((hue, i) => sk.disc(l + 0.14 + i * 0.12, t - 0.1, 0.035, hue, 0.55, 4));
  // Grid of cards, art over a caption, one selected; an inspector down the right side.
  const gx0 = l + 0.12, ix = rt - 0.78, cw = (ix - 0.1 - gx0) / 4, chh = (t - 0.35 - 0.25) / 3;
  for (let i = 0; i < 12; i++) {
    const c = i % 4, rw = Math.floor(i / 4), x0 = gx0 + c * cw, y1 = t - 0.32 - rw * chh, sel = i === 5;
    sk.box(x0, y1 - chh + 0.08, x0 + cw - 0.08, y1, sel ? 1 : 0.15, sel ? 0.8 : 0.38, sel ? 2.6 : 1.3);
    sk.disc(x0 + (cw - 0.08) / 2, y1 - (chh - 0.08) * 0.42, Math.min(cw, chh) * 0.24, 0.1 + ((i * 0.37) % 0.8), sel ? 0.55 : 0.32, 1.2, sel ? MODE.SHIMMER : 0);
    sk.text(x0 + 0.06, y1 - chh + 0.17, cw - 0.25, 0.15, 0.3);
  }
  sk.seg(ix, 0.12, ix, t - 0.2, 0.15, 0.3);
  sk.box(ix + 0.12, t - 0.95, rt - 0.12, t - 0.32, 1, 0.55, 1.6);
  sk.disc((ix + rt) / 2, t - 0.63, 0.18, 1, 0.4, 1.2);
  for (let i = 0; i < 5; i++) sk.text(ix + 0.12, t - 1.15 - i * 0.18, 0.25 + r() * 0.3, i === 0 ? 1 : 0.2, i === 0 ? 0.5 : 0.3);
  // Phone, upper right: one library list.
  const PP = plane(3.05, 1.15, -0.35, -0.35), p = kit(w, r, PP, out);
  rrect(p, -0.42, -0.8, 0.42, 0.8, 0.12, 0.6, 0.6, 2.4);
  p.seg(-0.1, 0.72, 0.1, 0.72, 0.6, 0.5, 3);
  for (let i = 0; i < 6; i++) { const y = 0.5 - i * 0.22; p.box(-0.32, y - 0.08, -0.16, y + 0.08, 0.6, 0.45, 1.6); p.text(-0.08, y, 0.36, 0.6, 0.3); }
  // Handheld, lower right: a generic box with a tiny screen and two round buttons.
  const DP = plane(3.0, -1.35, 0.55, -0.35), d = kit(w, r, DP, out);
  rrect(d, -0.72, -0.4, 0.72, 0.4, 0.16, 0.9, 0.6, 2.4);
  d.box(-0.55, -0.18, -0.02, 0.22, 0.9, 0.55, 2);
  d.fill(-0.5, -0.13, -0.07, 0.17, 0.9, 0.2, 1.4, MODE.SHIMMER);
  d.arc(0.3, 0.02, 0.13, 0, 6.283, 0.9, 0.55, 2.4);
  d.disc(0.55, 0.18, 0.06, 0.9, 0.6, 3);
  d.disc(0.55, -0.15, 0.05, 0.9, 0.5, 3);
  // The figure's tag into the library, then the library out to both devices.
  const scr = S(rt - 0.3, t - 0.63, 0.02);
  link(w, r, out, [-3.15, fy + 1.9, 0.5], [-2.3, 1.1, 0.6], S(l + 0.4, t - 0.6, 0.02), 1, 0.55, 0.05, 12);
  link(w, r, out, scr, [2.4, 1.9, 0.0], PP(-0.45, 0.1, 0), 1, 0.6, 0.06, 12);
  link(w, r, out, S(rt - 0.2, 0.5, 0.02), [2.0, -0.4, 0.6], DP(-0.75, 0.1, 0), 1, 0.6, 0.06, 12);
  draw(w, r, out, n);
}

const SHAPES = [planner, homeConsole, library];

function shapeBuild(k: number, n: number): Formation {
  const r = mulberry(SEEDS[k]!);
  const w = new Writer(n);
  SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
  pageDust(w, r, n - w.i);
  return w.finish();
}

const projects: FormationDef = {
  // Same framing as pillars, so the trio slots and drag-to-turn behave alike.
  view: { w: 8, h: 7, spin: 0, tilt: 0.06, pitch: 0.12, drag: true, swing: 0.3 },
  build(n, ctx) {
    if (ctx.group === "trio") return trioBuild(n, ctx.focus);
    return shapeBuild(Math.min(SHAPES.length, Math.max(1, ctx.focus ?? 1)) - 1, n);
  },
};

// two-up.ts passes the ?trio= variant as focus 2..4 on the grouped beat, as for pillars.
function trioBuild(n: number, focus?: number): Formation {
  const lay = focus && focus >= 2 ? TRIO_LAYOUTS[TRIO_NAMES[focus - 2]!] : undefined;
  if (lay) return composite(n, lay.map((l, k) => ({ build: (m: number) => shapeBuild(k, m), ...l })), true);
  const v = projects.view, s = Math.min(GRID.w / 3 / v.w, GRID.h / 2 / v.h) * 0.95;
  return composite(n, [0, 1, 2].map((k) => ({ build: (m: number) => shapeBuild(k, m), x: (k - 1) * (GRID.w / 3), y: GRID.h / 4, s })));
}

export const formations: Partial<Record<FormationId, FormationDef>> = { projects };
