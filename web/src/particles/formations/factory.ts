import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";
import { pageDust } from "./dust";
import { draw, frame, kit, kit3, LINE, plane, type Plane, type Prim, type V } from "./kit";
import { composite, GRID } from "./composite";
import { TRIO_LAYOUTS, TRIO_NAMES } from "./trio-layout";

// Focus 1 machines on the ERP, 2 two systems one flow, 3 installs itself.
const SEEDS = [31, 32, 33] as const;
const X: V = [1, 0, 0], Y: V = [0, 1, 0], Z: V = [0, 0, 1];
type RGB = [number, number, number];
const GREEN: RGB = [0.22, 0.92, 0.38], AMBER: RGB = [1, 0.62, 0.1], RED: RGB = [1, 0.18, 0.14];
// SIGNAL hues: below 0.5 starts amber, above starts red (modes/signal).
const AMBER_SIG = 0.1, RED_SIG = 0.8;

function extras(w: Writer, r: Rand, out: Prim[]) {
  const j = () => gauss(r) * 0.006;
  // u along the stroke sets when each dot turns green, so a line greens from its start.
  const sig = (P: Plane, x0: number, y0: number, x1: number, y1: number, hue: number, b: number, u0: number, u1: number, d = 2) =>
    out.push({ wgt: Math.hypot(x1 - x0, y1 - y0) * LINE * d, put: () => { const s = r(), p = P(x0 + (x1 - x0) * s + j(), y0 + (y1 - y0) * s + j()); w.put(p[0], p[1], p[2], hue, b + r() * 0.08, MODE.SIGNAL, u0 + (u1 - u0) * s); } });
  const lamp = (c: V, rad: number, hue: number, u: number, wgt: number) =>
    out.push({ wgt, put: () => { const g = () => gauss(r) * rad; w.put(c[0] + g(), c[1] + g(), c[2] + g(), hue, 0.85 + r() * 0.1, MODE.SIGNAL, u); } });
  const tint = (P: Plane, x0: number, y0: number, x1: number, y1: number, c: RGB, b: number, d = 1) =>
    out.push({ wgt: Math.abs((x1 - x0) * (y1 - y0)) * d, put: () => { const p = P(x0 + (x1 - x0) * r(), y0 + (y1 - y0) * r()); w.put(p[0], p[1], p[2], 0, b + r() * 0.08, MODE.TINT, 0, ...c); } });
  // A card whose dots share one u, so SEQUENCE lights it whole as the head passes.
  const card = (P: Plane, cx: number, cy: number, W: number, H: number, hue: number, b: number, u: number) => {
    const edge = (x0: number, y0: number, x1: number, y1: number, d: number) =>
      out.push({ wgt: Math.hypot(x1 - x0, y1 - y0) * LINE * d, put: () => { const s = r(), p = P(x0 + (x1 - x0) * s + j(), y0 + (y1 - y0) * s + j()); w.put(p[0], p[1], p[2], hue, b, MODE.SEQUENCE, u); } });
    const x0 = cx - W / 2, x1 = cx + W / 2, y0 = cy - H / 2, y1 = cy + H / 2;
    edge(x0, y0, x1, y0, 3); edge(x1, y0, x1, y1, 3); edge(x1, y1, x0, y1, 3); edge(x0, y1, x0, y0, 3);
    edge(x0 + 0.06, cy + H * 0.15, x1 - 0.08, cy + H * 0.15, 4); edge(x0 + 0.06, cy - H * 0.18, cx + 0.02, cy - H * 0.18, 4);
  };
  return { sig, lamp, tint, card };
}

// A CNC-like machine on the floor at (x, fy, z): enclosure, a window onto the spindle, a control panel
// and a stack light whose lamp cycles amber to green. Returns the lamp's position.
function machine(w: Writer, r: Rand, out: Prim[], x: number, fy: number, z: number, u: number, s = 1): V {
  const k3 = kit3(w, r, out), ex = extras(w, r, out);
  const hw = 0.78 * s, hh = 0.6 * s, hd = 0.55 * s, cy = fy + 0.12 * s + hh;
  k3.cube([x, fy + 0.06 * s, z], [hw + 0.06 * s, 0.06 * s, hd + 0.05 * s], 0.35, 0.3, 1.2);
  k3.cube([x, cy, z], [hw, hh, hd], 0.3, 0.42, 1.6);
  const f = kit(w, r, plane(x, cy, z + hd), out);
  // Window with the spindle and a part in the vise.
  f.box(-0.62 * s, -0.36 * s, 0.14 * s, 0.42 * s, 0.4, 0.45, 1.6);
  f.seg(-0.24 * s, 0.42 * s, -0.24 * s, 0.02 * s, 0.6, 0.55, 3);
  f.box(-0.32 * s, 0.22 * s, -0.16 * s, 0.42 * s, 0.6, 0.4, 2);
  f.disc(-0.24 * s, 0.0, 0.035 * s, 0.1, 0.8, 4, MODE.SHIMMER);
  f.fill(-0.48 * s, -0.3 * s, 0.0, -0.12 * s, 0.6, 0.22, 0.9);
  f.seg(0.08 * s, -0.12 * s, 0.08 * s, 0.22 * s, 0.35, 0.5, 2.5);
  // Control panel: a small screen and a keypad.
  f.box(0.26 * s, -0.4 * s, 0.68 * s, 0.44 * s, 0.35, 0.4, 1.4);
  f.fill(0.3 * s, 0.14 * s, 0.64 * s, 0.38 * s, 0.9, 0.18, 1.2);
  for (let i = 0; i < 3; i++) for (let jj = 0; jj < 3; jj++) f.disc((0.34 + i * 0.13) * s, (-0.04 - jj * 0.11) * s, 0.025 * s, 0.4, 0.4, 3);
  // Stack light on the roof.
  const top = cy + hh, px = x + hw - 0.14 * s, pz = z - 0.1 * s;
  k3.line([px, top, pz], [px, top + 0.42 * s, pz], 0.35, 0.45, 3);
  const c: V = [px, top + 0.52 * s, pz];
  k3.ring(c, X, Z, 0.11 * s, 0.35, 0.4, 3);
  k3.ring([c[0], c[1] + 0.1 * s, c[2]], X, Z, 0.11 * s, 0.35, 0.4, 3);
  ex.lamp(c, 0.05 * s, AMBER_SIG, u, 0.08 * s);
  return c;
}

// Focus 1: three machines on a shop floor streaming state up into a dashboard with a state strip per machine.
function shopFloor(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out), ex = extras(w, r, out);
  const fy = -2.6;
  const fk = kit(w, r, frame([0, fy, 0.35], X, [0, 0, -1]), out);
  fk.box(-3.9, -1.35, 3.9, 1.35, 0.35, 0.3, 1.4);
  for (let x = -3.1; x < 3.5; x += 0.78) fk.seg(x, -1.35, x, 1.35, 0.35, 0.12, 0.7);
  for (let y = -0.7; y < 1.3; y += 0.68) fk.seg(-3.9, y, 3.9, y, 0.35, 0.12, 0.7);
  const lamps = [-2.55, 0, 2.55].map((x, i) => machine(w, r, out, x, fy, 0.35, 0.1 + i * 0.4));
  // The dashboard floats behind and above, leaning toward the viewer.
  const D = frame([0, 1.55, -0.55], X, [0, Math.cos(0.2), Math.sin(0.2)]);
  const dk = kit(w, r, D, out);
  const W = 3.3, H = 1.25;
  dk.box(-W, -H, W, H, 0.35, 0.45, 1.6);
  dk.seg(-W, H - 0.3, W, H - 0.3, 0.35, 0.3);
  [0, 0.5, 1].forEach((hue, i) => dk.disc(-W + 0.18 + i * 0.15, H - 0.15, 0.045, hue, 0.55, 4));
  dk.text(-W + 0.7, H - 0.15, 1.6, 0.4, 0.35);
  dk.text(W - 1.1, H - 0.15, 0.9, 0.2, 0.3);
  // Time axis with hour ticks under the strips.
  const ax0 = -W + 1.15, ax1 = W - 0.25, ay = -H + 0.32;
  dk.seg(ax0, ay, ax1, ay, 0.35, 0.4, 1.4);
  for (let x = ax0; x <= ax1 + 0.01; x += (ax1 - ax0) / 8) { dk.seg(x, ay, x, ay - 0.08, 0.35, 0.4, 2); dk.fill(x - 0.08, ay - 0.2, x + 0.08, ay - 0.15, 0.35, 0.3, 2.4); }
  const rows = [0.5, 0.05, -0.4];
  rows.forEach((ry, i) => {
    dk.text(-W + 0.2, ry, 0.55, 0.4, 0.32);
    dk.disc(-W + 0.92, ry, 0.06, 0, 0.6, 3);
    // Running (green) most of the shift, idle (amber) gaps, one short stop (red) on the middle machine.
    let x = ax0;
    while (x < ax1 - 0.02) {
      const run = r() < 0.68, len = Math.min(ax1 - x, run ? 0.35 + r() * 0.8 : 0.12 + r() * 0.3);
      const c = i === 1 && x > 0.4 && x < 1.2 ? RED : run ? GREEN : AMBER;
      ex.tint(D, x + 0.01, ry - 0.13, x + len - 0.01, ry + 0.13, c, 0.42, 0.7);
      x += len;
    }
    // The stream from that machine's lamp lands at the live end of its strip.
    k3.flow(lamps[i]!, D(ax1, ry), 0.15 + i * 0.35, 0.6, 0.5, 0.035);
  });
  dk.seg(ax1, ay, ax1, H - 0.4, 0.1, 0.6, 3);
  dk.disc(ax1, H - 0.4, 0.05, 0.1, 0.85, 4, MODE.SHIMMER);
  draw(w, r, out, n);
}

// A system cabinet at x: a 3D enclosure with a screen on its front face; `body` draws the screen.
function cabinet(w: Writer, r: Rand, out: Prim[], x: number, body: (k: ReturnType<typeof kit>) => void) {
  const k3 = kit3(w, r, out);
  const hw = 0.85, hh = 1.6, hd = 0.55;
  k3.cube([x, 0, 0], [hw, hh, hd], 0.35, 0.4, 1.6);
  for (const y of [-hh + 0.35, -hh + 0.6]) k3.line([x - hw, y, hd], [x + hw, y, hd], 0.35, 0.3, 1.2);
  const k = kit(w, r, plane(x, 0.25, hd + 0.01), out);
  k.box(-hw + 0.1, -1.05, hw - 0.1, 1.25, 0.35, 0.45, 1.4);
  k.seg(-hw + 0.1, 1.0, hw - 0.1, 1.0, 0.35, 0.3);
  k.text(-hw + 0.2, 1.12, 0.8, 0.4, 0.35);
  body(k);
  for (let i = 0; i < 4; i++) k.disc(-hw + 0.25 + i * 0.16, -1.55 + 0.25, 0.035, i === 3 ? 0.1 : 1, 0.6, 4, i === 3 ? MODE.SHIMMER : 0);
}

// Focus 2: two systems either side, records moving both ways down one pipeline through a check gate.
function twoSystems(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out), ex = extras(w, r, out);
  const L = -3.0, R = 3.0, x0 = L + 0.85, x1 = R - 0.85;
  // Left: a records table.
  cabinet(w, r, out, L, (k) => {
    for (let i = 0; i < 7; i++) {
      const y = 0.82 - i * 0.26;
      if (i % 2 === 0) k.fill(-0.72, y - 0.1, 0.72, y + 0.1, 0.35, 0.08, 0.6);
      k.text(-0.68, y, 0.35, 0.1, 0.32); k.text(-0.22, y, 0.45, 0.35, 0.28); k.text(0.32, y, 0.34, 0.35, 0.28);
    }
    k.seg(-0.27, 0.95, -0.27, -0.98, 0.35, 0.2); k.seg(0.27, 0.95, 0.27, -0.98, 0.35, 0.2);
  });
  // Right: a production view, bars over a short list.
  cabinet(w, r, out, R, (k) => {
    k.seg(-0.65, 0.05, 0.68, 0.05, 0.35, 0.35);
    [0.45, 0.7, 0.55, 0.85, 0.62, 0.78].forEach((h, i) => k.fill(-0.6 + i * 0.21, 0.07, -0.47 + i * 0.21, 0.07 + h, 0.9, 0.3, 1.1));
    for (let i = 0; i < 3; i++) { const y = -0.25 - i * 0.26; k.disc(-0.6, y, 0.05, 1, 0.55, 3); k.text(-0.45, y, 0.9 + r() * 0.2, 0.6, 0.3); }
  });
  // The pipeline: rings along a tube, two lanes inside it.
  const pr = 0.48;
  for (let x = x0; x <= x1 + 0.01; x += 0.5) k3.ring([x, 0, 0], Y, Z, pr, 0.35, x === x0 || x > x1 - 0.1 ? 0.45 : 0.22, 1.4);
  for (const [y, z] of [[pr, 0], [-pr, 0], [0, pr], [0, -pr]] as const) k3.line([x0, y, z], [x1, y, z], 0.35, 0.25, 1);
  const P = plane(0, 0, 0);
  const span = x1 - x0;
  for (const [ly, hue, dir] of [[0.2, 0.1, 1], [-0.2, 0.9, -1]] as const) {
    // Cards sit along the lane; SEQUENCE lights them in u order, so dir sets which way they read as moving.
    for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.62) {
      if (Math.abs(x) < 0.3) continue;
      const t = (x - x0) / span;
      ex.card(P, x, ly, 0.42, 0.26, hue, 0.55, dir > 0 ? t * 0.999 : (1 - t) * 0.999);
    }
    // Short hops, so each comet runs close to the lane instead of bowing off it.
    for (let s = 0; s < 8; s++) {
      const a: V = [x0 + (span * s) / 8, ly, 0], b: V = [x0 + (span * (s + 1)) / 8, ly, 0];
      k3.flow(dir > 0 ? a : b, dir > 0 ? b : a, hue, 0.55, 0.06, 0.02);
    }
    // Chevrons at each end point the lane's way.
    for (const cx of [x0 + 0.12, x1 - 0.12]) { k3.line([cx - 0.07 * dir, ly + 0.08, 0], [cx + 0.05 * dir, ly, 0], hue, 0.6, 4); k3.line([cx + 0.05 * dir, ly, 0], [cx - 0.07 * dir, ly - 0.08, 0], hue, 0.6, 4); }
  }
  // The gate: an upright frame round the pipe with a scan line and a tick above it.
  // A thick frame so it reads face-on as well as turned.
  k3.cube([0, 0, 0], [0.14, 0.72, 0.72], 0.0, 0.5, 2.2);
  k3.cube([0, 0, 0], [0.2, 0.8, 0.8], 0.0, 0.25, 1.2);
  const G = kit(w, r, frame([0, 0, 0], Z, Y), out);
  G.fill(-0.6, -0.02, 0.6, 0.02, 0.0, 0.5, 6, MODE.SHIMMER);
  k3.line([0, 0.8, 0], [0, 1.0, 0], 0.0, 0.45, 3);
  const T = kit(w, r, plane(0, 1.4, 0), out);
  T.tick(0, 0, 0.26, 0, 0.85, 6);
  T.arc(0, 0.02, 0.4, 0, 6.283, 0.0, 0.45, 2.5);
  // Ports where the pipe meets each cabinet.
  for (const x of [x0, x1]) k3.ring([x, 0, 0], Y, Z, pr + 0.1, 0.35, 0.5, 2.5);
  draw(w, r, out, n);
}

// Focus 3: a gateway on a machine pairs with a phone; the link and the phone's checks turn red to green,
// then the machine's lamp comes on.
function selfInstall(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out), ex = extras(w, r, out);
  const fy = -2.5;
  const fk = kit(w, r, frame([-1.6, fy, 0], X, [0, 0, -1]), out);
  fk.box(-1.8, -1.0, 1.8, 1.0, 0.35, 0.25, 1.2);
  machine(w, r, out, -2.0, fy, -0.15, 1.0, 1.1);
  // Gateway: a box on a bracket at the machine's side, three LEDs, an antenna and radio arcs.
  const gc: V = [-0.35, -1.55, 0.45], gs: V = [0.5, 0.3, 0.32];
  k3.cube(gc, gs, 0.6, 0.5, 2);
  k3.line([gc[0] - gs[0], gc[1], gc[2] - 0.1], [-2.0 + 0.86, gc[1] + 0.1, -0.15], 0.35, 0.35, 2);
  const gf = plane(gc[0], gc[1], gc[2] + gs[2] + 0.01);
  const gk = kit(w, r, gf, out);
  gk.text(-0.4, 0.12, 0.45, 0.4, 0.35);
  for (let i = 0; i < 5; i++) gk.seg(-0.4 + i * 0.09, -0.18, -0.4 + i * 0.09, -0.04, 0.35, 0.3, 2);
  [0.0, 0.3, 0.6].forEach((u, i) => ex.lamp(gf(0.12 + i * 0.12, -0.1), 0.02, RED_SIG, u, 0.006));
  const ant0: V = [gc[0] + gs[0] - 0.12, gc[1] + gs[1], gc[2]], tip: V = [ant0[0], ant0[1] + 0.6, ant0[2]];
  k3.line(ant0, tip, 0.6, 0.55, 3.5);
  k3.blob(tip, 0.03, 0.6, 0.8, 0.003, MODE.SHIMMER);
  const tv: V = [0.85, 0.5, 0.15], tl = Math.hypot(...tv);
  for (let a = 1; a <= 3; a++) k3.ring(tip, [tv[0] / tl, tv[1] / tl, tv[2] / tl], Y, 0.18 * a, 0.6, 0.55 - a * 0.1, 2.5, -0.7, 0.7);
  // Phone, turned a little toward the gateway.
  const PH = plane(2.5, 0.35, 0.35, -0.3);
  const pk = kit(w, r, PH, out);
  const W = 0.95, H = 1.95;
  pk.box(-W, -H, W, H, 0.35, 0.5, 1.8);
  pk.box(-W + 0.08, -H + 0.25, W - 0.08, H - 0.25, 0.35, 0.3, 1.2);
  pk.seg(-0.2, H - 0.12, 0.2, H - 0.12, 0.35, 0.5, 3);
  pk.seg(-0.3, -H + 0.12, 0.3, -H + 0.12, 0.35, 0.45, 3);
  // Pairing badge, then a checklist whose ticks pass in order, then a progress bar.
  pk.arc(0, 1.2, 0.32, 0, 6.283, 0.6, 0.5, 2.5);
  pk.disc(-0.1, 1.08, 0.04, 0.6, 0.7, 4);
  for (let a = 1; a <= 3; a++) pk.arc(-0.1, 1.08, 0.08 * a, 0.15, 1.42, 0.6, 0.6 - a * 0.06, 3.5);
  pk.text(-0.5, 0.75, 1.0, 0.4, 0.35);
  [0.15, 0.4, 0.65, 0.9].forEach((u, i) => {
    const y = 0.35 - i * 0.38;
    pk.box(-0.72, y - 0.12, -0.48, y + 0.12, 0.35, 0.4, 2);
    ex.sig(PH, -0.68, y, -0.62, y - 0.07, RED_SIG, 0.75, u, u, 6); ex.sig(PH, -0.62, y - 0.07, -0.5, y + 0.1, RED_SIG, 0.75, u, u, 6);
    pk.text(-0.36, y, 0.75 + r() * 0.3, 0.4, 0.3);
  });
  const by = -1.3;
  pk.box(-0.72, by - 0.09, 0.72, by + 0.09, 0.35, 0.4, 2);
  ex.sig(PH, -0.68, by, 0.68, by, RED_SIG, 0.6, 0, 1, 14);
  // The link: a dotted arc from the antenna to the phone, greening from the gateway end.
  const end = PH(-W, 0.2);
  const ctrl: V = [(tip[0] + end[0]) / 2, Math.max(tip[1], end[1]) + 0.9, 0.6];
  const at = (s: number): V => [0, 1, 2].map((c) => (1 - s) * (1 - s) * tip[c]! + 2 * (1 - s) * s * ctrl[c]! + s * s * end[c]!) as V;
  out.push({ wgt: 4.5 * LINE * 5, put: () => { const s = Math.round(r() * 26) / 26 + gauss(r) * 0.006, p = at(Math.min(1, Math.max(0, s))); w.put(p[0] + gauss(r) * 0.012, p[1] + gauss(r) * 0.012, p[2], RED_SIG, 0.75 + r() * 0.1, MODE.SIGNAL, s); } });
  draw(w, r, out, n);
}

const SHAPES = [shopFloor, twoSystems, selfInstall];

function shapeBuild(k: number, n: number): Formation {
  const r = mulberry(SEEDS[k]!);
  const w = new Writer(n);
  SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
  pageDust(w, r, n - w.i);
  return w.finish();
}

const view = { w: 8.4, h: 7, spin: 0, tilt: 0.06, pitch: 0.12, drag: true, swing: 0.3 };

const factory: FormationDef = {
  // Flat screens read wrong from behind, so these sway about the front like the pillars; drag turns them.
  view,
  build(n, ctx) {
    if (ctx.group === "duo") return duoBuild(n);
    if (ctx.group === "trio") return trioBuild(n, ctx.focus);
    return shapeBuild(Math.min(SHAPES.length, Math.max(1, ctx.focus ?? 1)) - 1, n);
  },
};

// Checkerboard like agent-paths: machines top right, the two systems bottom left (see shaders pivotOf).
function duoBuild(n: number): Formation {
  const s = Math.min(GRID.w / 2 / view.w, GRID.h / 2 / view.h) * 0.95;
  return composite(n, [
    { build: (m) => shapeBuild(0, m), x: GRID.w / 4, y: GRID.h / 4, s },
    { build: (m) => shapeBuild(1, m), x: -GRID.w / 4, y: -GRID.h / 4, s },
  ]);
}

// Same trio slots as the pillars; two-up.ts passes the ?trio= variant as focus 2..4.
function trioBuild(n: number, focus?: number): Formation {
  const name = focus && focus >= 2 ? TRIO_NAMES[focus - 2] : undefined, lay = name && TRIO_LAYOUTS[name];
  // The two-systems model is taller than the pillars' middle one; on the stairs it would run into the first copy.
  const drop = (k: number) => (name === "stairs" && k === 1 ? 0.75 : 0);
  if (lay) return composite(n, lay.map((l, k) => ({ build: (m: number) => shapeBuild(k, m), ...l, y: l.y - drop(k) })), true);
  const s = Math.min(GRID.w / 3 / view.w, GRID.h / 2 / view.h) * 0.95;
  return composite(n, [0, 1, 2].map((k) => ({ build: (m: number) => shapeBuild(k, m), x: (k - 1) * (GRID.w / 3), y: GRID.h / 4, s })));
}

export const formations: Partial<Record<FormationId, FormationDef>> = { factory };
