import type { Formation } from "../types";
import { gauss, mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";
import { pageDust } from "./dust";
import { draw, frame, kit, kit3, plane, type Prim, type V } from "./kit";

const X: V = [1, 0, 0], Y: V = [0, 1, 0], Z: V = [0, 0, 1];

function finish(w: Writer, r: Rand, n: number) {
  pageDust(w, r, n - w.i);
  return w.finish();
}

// Production AI agents: the interface on top, the agent and its tools in the middle, the data below,
// API traffic between the tiers and a trace strip with eval ticks beside it.
function system(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  // Interface: a browser window holding a short chat.
  const ui = kit(w, r, plane(-0.3, 2.15, -0.2, 0.18), out);
  const W = 3.4, H = 1.55;
  ui.box(-W / 2, -H / 2, W / 2, H / 2, 0.3, 0.42);
  ui.seg(-W / 2, H / 2 - 0.22, W / 2, H / 2 - 0.22, 0.3, 0.3);
  [0, 0.5, 1].forEach((hue, i) => ui.disc(-W / 2 + 0.14 + i * 0.13, H / 2 - 0.11, 0.04, hue, 0.55, 4));
  ui.box(-W / 2 + 0.6, H / 2 - 0.17, W / 2 - 0.4, H / 2 - 0.05, 0.3, 0.25, 1.2);
  ui.box(0.1, 0.18, W / 2 - 0.15, 0.48, 0, 0.4, 1.4);
  ui.text(0.2, 0.33, 1.2, 0, 0.32);
  ui.box(-W / 2 + 0.15, -0.5, 0.6, 0.08, 1, 0.4, 1.4);
  for (let l = 0; l < 3; l++) ui.text(-W / 2 + 0.28, -0.05 - l * 0.14, 1.6 - l * 0.35, 1, 0.3);
  ui.box(-W / 2 + 0.15, -H / 2 + 0.08, W / 2 - 0.15, -H / 2 + 0.24, 0.3, 0.3, 1.2);
  ui.seg(W / 2 - 0.34, -H / 2 + 0.2, W / 2 - 0.24, -H / 2 + 0.16, 0, 0.6, 3);
  ui.seg(W / 2 - 0.24, -H / 2 + 0.16, W / 2 - 0.34, -H / 2 + 0.12, 0, 0.6, 3);
  // Agent: a wireframe globe with a bright core, six tool cubes on a tilted orbit.
  const c: V = [0, 0.05, 0], R = 0.72;
  for (let i = 1; i < 6; i++) { const t = -1 + (i * 2) / 6, y = R * t, rr = R * Math.sqrt(1 - t * t); k3.ring([c[0], c[1] + y, c[2]], X, Z, rr, 0.55, 0.35, 1.2); }
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6; k3.ring(c, [Math.cos(a), 0, Math.sin(a)], Y, R, 0.6, 0.3, 1.2); }
  k3.blob(c, 0.14, 0.5, 0.6, 0.025, MODE.SHIMMER);
  const tilt = 0.35;
  const orbit = (a: number): V => [c[0] + Math.cos(a) * 1.85, c[1] + Math.sin(a) * 1.85 * Math.sin(tilt) * 0.6, c[2] + Math.sin(a) * 1.85 * Math.cos(tilt)];
  k3.ring(c, X, [0, Math.sin(tilt) * 0.6, Math.cos(tilt)], 1.85, 0.4, 0.18, 0.8);
  for (let i = 0; i < 6; i++) {
    const p = orbit((i / 6) * Math.PI * 2 + 0.3), s = 0.17;
    k3.cube(p, [s, s, s], i / 5, 0.5, 2);
    k3.blob(p, 0.04, i / 5, 0.6, 0.004);
    k3.flow(c, p, i / 5, 0.45, 0.012, 0.02);
  }
  // Data: three databases, each a stack of discs.
  for (const x of [-1.5, 0, 1.5]) {
    const base: V = [x, -2.6, 0.1], h = 0.75, rad = 0.42;
    for (let l = 0; l <= 3; l++) k3.ring([base[0], base[1] + (l * h) / 3, base[2]], X, [0, 0, 1], rad, 0.2 + l * 0.05, l === 3 ? 0.45 : 0.3, 1.4);
    for (const sx of [-1, 1]) k3.line([x + sx * rad, base[1], base[2]], [x + sx * rad, base[1] + h, base[2]], 0.2, 0.35, 1.4);
    k3.flow([x, base[1] + h + 0.05, base[2]], [c[0] + x * 0.2, c[1] - R, c[2]], 0.15, 0.45, 0.02);
    k3.flow([c[0] + x * 0.2, c[1] - R, c[2]], [x, base[1] + h + 0.05, base[2]], 0.85, 0.4, 0.012);
  }
  k3.flow([c[0], c[1] + R, c[2]], [-0.3, 2.15 - H / 2, -0.2], 0.9, 0.5, 0.02);
  k3.flow([-0.6, 2.15 - H / 2, -0.2], [c[0] - 0.2, c[1] + R, c[2]], 0.1, 0.45, 0.015);
  // Trace strip: every step a span with its eval tick.
  const tr = kit(w, r, plane(2.75, 0, 0.3, -0.25), out);
  tr.seg(-0.45, 1.3, -0.45, -1.3, 0.3, 0.3);
  for (let i = 0; i < 8; i++) {
    const y = 1.15 - i * 0.32, x0 = -0.4 + (i % 3) * 0.1, len = 0.25 + ((i * 37) % 5) * 0.09;
    tr.fill(x0, y - 0.05, x0 + len, y + 0.05, 0.2 + i * 0.08, 0.3, 1.3);
    tr.tick(x0 + len + 0.12, y, 0.05, i === 5 ? 0 : 1, 0.75, 5);
  }
  draw(w, r, out, n);
}

// Checked before it merges: a 3D git graph. Branches leave main, pass three gates (CI, review bot, my review)
// and merge back; one finding loops back to its worker; the pull request card floats above; main runs into production.
function merge(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  const mainY = -1.5, x0 = -3.5, x1 = 2.6;
  k3.line([x0, mainY, 0], [x1, mainY, 0], 0.15, 0.45, 2.5);
  k3.flow([x0, mainY, 0], [x1, mainY, 0], 0.1, 0.55, 0.06, 0.015);
  const node = (p: V, hue: number, br: number) => { k3.ring(p, X, Y, 0.09, hue, br, 4); k3.blob(p, 0.025, hue, br, 0.002); };
  for (let x = x0 + 0.3; x < x1; x += 0.75) node([x, mainY, 0], 0.15, 0.5);
  const branches = [
    { a: -3.1, b: -0.4, y: -0.05, z: -0.5, hue: 0.35 },
    { a: -2.4, b: 0.9, y: 0.7, z: 0.45, hue: 0.6 },
    { a: -1.6, b: 2.0, y: 1.4, z: -0.2, hue: 0.85 },
  ];
  for (const [bi, br] of branches.entries()) {
    const lift = 0.55, p0: V = [br.a, mainY, 0], p1: V = [br.a + lift, br.y, br.z], p2: V = [br.b - lift, br.y, br.z], p3: V = [br.b, mainY, 0];
    k3.line(p0, p1, br.hue, 0.4, 2); k3.line(p1, p2, br.hue, 0.4, 2); k3.line(p2, p3, br.hue, 0.4, 2);
    k3.flow(p1, p2, br.hue, 0.5, 0.03, 0.012);
    for (let x = p1[0] + 0.3; x < p2[0] - 0.9; x += 0.55) node([x, br.y, br.z], br.hue, 0.5);
    node(p3, 1, 0.75);
    // Three gates just before the merge, each an upright frame with a tick over it.
    for (let g = 0; g < 3; g++) {
      const gx = p2[0] - 0.75 + g * 0.28, s = 0.2;
      const P = frame([gx, br.y, br.z], Z, Y);
      const gk = kit(w, r, P, out);
      gk.box(-s, -s, s, s, 1, 0.45, 2.2);
      gk.tick(0, s + 0.15, 0.08, 1, 0.75, 5);
    }
    // The middle branch gets a review finding that loops back to an earlier commit.
    if (bi === 1) {
      const lc: V = [p2[0] - 1.15, br.y + 0.05, br.z], rad = 0.55;
      k3.ring(lc, X, Y, rad, 0, 0.45, 2, 0.15, Math.PI - 0.15);
      for (let i = 0; i < 6; i++) { const a = 0.2 + (i / 5) * (Math.PI - 0.4); k3.blob([lc[0] + Math.cos(a) * rad, lc[1] + Math.sin(a) * rad, lc[2]], 0.02, 0, 0.6, 0.0015, MODE.SHIMMER); }
      const tipA = Math.PI - 0.15, tip: V = [lc[0] + Math.cos(tipA) * rad, lc[1] + Math.sin(tipA) * rad, lc[2]];
      k3.line(tip, [tip[0] + 0.12, tip[1] + 0.1, tip[2]], 0, 0.55, 3); k3.line(tip, [tip[0] + 0.14, tip[1] - 0.06, tip[2]], 0, 0.55, 3);
    }
  }
  // Production at the end of main: a small rack with status lights.
  for (let u = 0; u < 3; u++) {
    const cy = mainY - 0.3 + u * 0.3;
    k3.cube([x1 + 0.45, cy, 0], [0.38, 0.13, 0.3], 0.2, 0.42, 2);
    for (let l = 0; l < 3; l++) k3.blob([x1 + 0.2 + l * 0.12, cy, 0.31], 0.015, 1, 0.8, 0.0012, MODE.SHIMMER);
  }
  // The pull request card: title, diff lines, reviewers and an approved badge.
  const pr = kit(w, r, plane(1.1, 2.75, 0.6, -0.2), out);
  const W = 2.5, H = 1.15;
  pr.box(-W / 2, -H / 2, W / 2, H / 2, 0.3, 0.45);
  pr.text(-W / 2 + 0.15, H / 2 - 0.16, 1.3, 0.3, 0.42);
  pr.seg(-W / 2, H / 2 - 0.3, W / 2, H / 2 - 0.3, 0.3, 0.25);
  for (let l = 0; l < 4; l++) {
    const y = H / 2 - 0.44 - l * 0.13, add = l !== 2, hue = add ? 1 : 0;
    pr.fill(-W / 2 + 0.06, y - 0.055, W / 2 - 0.06, y + 0.055, hue, 0.08, 0.5);
    pr.text(-W / 2 + 0.2, y, 0.6 + ((l * 53) % 7) * 0.15, hue, 0.38);
  }
  for (let a = 0; a < 3; a++) pr.disc(-W / 2 + 0.2 + a * 0.2, -H / 2 + 0.15, 0.07, a / 2, 0.45, 3);
  pr.box(W / 2 - 0.95, -H / 2 + 0.06, W / 2 - 0.1, -H / 2 + 0.25, 1, 0.5, 2);
  pr.tick(W / 2 - 0.8, -H / 2 + 0.155, 0.06, 1, 0.8, 5);
  pr.text(W / 2 - 0.68, -H / 2 + 0.155, 0.5, 1, 0.45);
  draw(w, r, out, n);
}

// Full-stack product: an open laptop with a live dashboard, paired to a small sensor puck streaming data into the chart.
function laptop(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  const yaw = 0.42, ux: V = [Math.cos(yaw), 0, -Math.sin(yaw)], back: V = [-Math.sin(yaw), 0, -Math.cos(yaw)];
  const BW = 4.4, BD = 2.8, o: V = [-0.6, -1.9, 0.3];
  const base = frame(o, ux, back);
  const bk = kit(w, r, base, out);
  bk.box(-BW / 2, -BD / 2, BW / 2, BD / 2, 0.15, 0.42, 1.6);
  const under = frame([o[0], o[1] - 0.1, o[2]], ux, back);
  kit(w, r, under, out).box(-BW / 2, -BD / 2, BW / 2, BD / 2, 0.15, 0.3, 1.2);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k3.line(base(x * BW / 2, y * BD / 2), under(x * BW / 2, y * BD / 2), 0.15, 0.4, 2);
  // Keyboard: five rows of keys, a space bar, a trackpad.
  for (let row = 0; row < 5; row++) {
    const y = BD / 2 - 0.3 - row * 0.2, cols = 13, kw = (BW - 0.6) / cols;
    for (let col = 0; col < cols; col++) { const x = -BW / 2 + 0.3 + col * kw; bk.box(x + 0.015, y - 0.075, x + kw - 0.015, y + 0.075, 0.2, 0.22, 0.9); }
  }
  bk.box(-0.8, BD / 2 - 1.37, 0.8, BD / 2 - 1.22, 0.2, 0.25, 1);
  bk.box(-0.65, -BD / 2 + 0.15, 0.65, -BD / 2 + 0.85, 0.15, 0.3, 1.2);
  // Screen: hinged at the back edge, leaning back a little.
  const lean = 0.2, su: V = [back[0] * Math.sin(lean), Math.cos(lean), back[2] * Math.sin(lean)];
  const hinge = base(0, BD / 2);
  const SH = 2.9;
  const sc = frame(hinge, ux, su);
  const sk = kit(w, r, sc, out);
  sk.box(-BW / 2, 0, BW / 2, SH, 0.15, 0.45, 1.6);
  sk.box(-BW / 2 + 0.1, 0.1, BW / 2 - 0.1, SH - 0.1, 0.15, 0.3, 1.2);
  const top = SH - 0.1;
  sk.seg(-BW / 2 + 0.1, top - 0.2, BW / 2 - 0.1, top - 0.2, 0.15, 0.3);
  [0, 0.5, 1].forEach((hue, i) => sk.disc(-BW / 2 + 0.25 + i * 0.12, top - 0.1, 0.035, hue, 0.55, 4));
  sk.box(-BW / 2 + 0.7, top - 0.16, 0.6, top - 0.04, 0.15, 0.25, 1);
  // Sidebar nav.
  sk.seg(-BW / 2 + 0.75, top - 0.2, -BW / 2 + 0.75, 0.1, 0.15, 0.25);
  for (let l = 0; l < 7; l++) sk.text(-BW / 2 + 0.2, top - 0.4 - l * 0.22, 0.4, l === 1 ? 1 : 0.2, l === 1 ? 0.45 : 0.28);
  // Three KPI tiles, then the live chart.
  for (let t = 0; t < 3; t++) {
    const x = -BW / 2 + 0.9 + t * 0.92;
    sk.box(x, top - 0.75, x + 0.8, top - 0.3, 0.15, 0.35, 1.3);
    sk.text(x + 0.08, top - 0.42, 0.4, 0.2, 0.3);
    sk.fill(x + 0.08, top - 0.66, x + 0.08 + 0.3 + t * 0.12, top - 0.54, t === 2 ? 1 : 0.1, 0.4, 1.6);
  }
  const cx0 = -BW / 2 + 0.9, cx1 = BW / 2 - 0.25, cy0 = 0.3, cy1 = top - 0.95;
  sk.seg(cx0, cy0, cx1, cy0, 0.15, 0.3);
  for (let g = 1; g < 4; g++) sk.seg(cx0, cy0 + ((cy1 - cy0) * g) / 4, cx1, cy0 + ((cy1 - cy0) * g) / 4, 0.15, 0.12, 0.6);
  let py = cy0 + 0.35;
  const steps = 30;
  for (let i = 0; i < steps; i++) {
    const xa = cx0 + ((cx1 - cx0) * i) / steps, xb = cx0 + ((cx1 - cx0) * (i + 1)) / steps;
    const y = Math.max(cy0 + 0.05, Math.min(cy1 - 0.05, py + gauss(r) * 0.12 + 0.02));
    sk.seg(xa, py, xb, y, 1, i > steps - 5 ? 0.75 : 0.55, 2.4);
    sk.fill(xa, cy0, xb, (py + y) / 2, 1, 0.08, 0.3);
    py = y;
  }
  const live = sc(cx1, py, 0.02);
  k3.blob(live, 0.03, 1, 0.8, 0.003, MODE.SHIMMER);
  // The sensor puck: a short cylinder with a light, signal arcs toward the laptop and data streaming into the chart.
  const pk: V = [3.1, -1.75, 1.2], pr = 0.45, ph = 0.22;
  for (const dy of [0, ph]) k3.ring([pk[0], pk[1] + dy, pk[2]], X, Z, pr, 0.6, 0.45, 2);
  for (const sx of [-1, 1]) k3.line([pk[0] + sx * pr, pk[1], pk[2]], [pk[0] + sx * pr, pk[1] + ph, pk[2]], 0.6, 0.4, 2);
  k3.blob([pk[0], pk[1] + ph, pk[2]], 0.05, 1, 0.8, 0.004, MODE.SHIMMER);
  const toward: V = [-0.8, 0.45, -0.4], tl = Math.hypot(...toward), tv: V = [toward[0] / tl, toward[1] / tl, toward[2] / tl];
  for (let a = 1; a <= 3; a++) k3.ring([pk[0], pk[1] + ph + 0.05, pk[2]], tv, Y, 0.22 * a, 1, 0.5 - a * 0.08, 2.2, -0.6, 0.6);
  k3.flow([pk[0], pk[1] + ph + 0.1, pk[2]], live, 1, 0.55, 0.05, 0.04);
  draw(w, r, out, n);
}

const build = (shape: (w: Writer, r: Rand, n: number) => void, seed: number) => (n: number): Formation => {
  const r = mulberry(seed);
  const w = new Writer(n);
  shape(w, r, n - Math.floor(n * 0.06));
  return finish(w, r, n);
};

export const systemBuild = build(system, 21);
export const mergeBuild = build(merge, 22);
export const laptopBuild = build(laptop, 23);
export { laptop };
