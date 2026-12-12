import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { pageDust } from "./dust";
import { gauss, mulberry, type Rand } from "../rand";
import { draw, kit, LINE, plane, type Plane, type Prim } from "./kit";
import { laptop } from "./models";
import { MODE, Writer } from "../writer";
import { composite, GRID } from "./composite";
import { TRIO_LAYOUTS, TRIO_NAMES } from "./trio-layout";


// One seed per shape, so each focus is its own fixed figure.
const SEEDS = [16, 12, 17] as const;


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

// Focus 1 Agents you can check, 2 Full-stack product, 3 Solid foundations.
const SHAPES = [dashboard, laptop, circuit];

const pillars: FormationDef = {
  // Flat panels read wrong from behind, so these sway about the front; drag turns them by hand (owner).
  view: { w: 8, h: 7, spin: 0, tilt: 0.06, pitch: 0.12, drag: true, swing: 0.3 },
  build(n, ctx) {
    if (ctx.group === "trio") return trioBuild(n, ctx.focus);
    const k = Math.min(SHAPES.length, Math.max(1, ctx.focus ?? 1)) - 1;
    const r = mulberry(SEEDS[k]!);
    const w = new Writer(n);
    SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
    pageDust(w, r, n - w.i);
    return w.finish();
  },
};

function shapeBuild(k: number, n: number): Formation {
  const r = mulberry(SEEDS[k]!);
  const w = new Writer(n);
  SHAPES[k]!(w, r, n - Math.floor(n * 0.06));
  pageDust(w, r, n - w.i);
  return w.finish();
}

// Triptych: the three models across the top row, their copy underneath.
function trioBuild(n: number, focus?: number): Formation {
  // two-up.ts passes the ?trio= variant as focus 2..4 on the grouped beat.
  const lay = focus && focus >= 2 ? TRIO_LAYOUTS[TRIO_NAMES[focus - 2]!] : undefined;
  if (lay) return composite(n, lay.map((l, k) => ({ build: (m: number) => shapeBuild(k, m), ...l })), true);
  const v = pillars.view, s = Math.min(GRID.w / 3 / v.w, GRID.h / 2 / v.h) * 0.95;
  return composite(n, [0, 1, 2].map((k) => ({ build: (m: number) => shapeBuild(k, m), x: (k - 1) * (GRID.w / 3), y: GRID.h / 4, s })));
}

/** The console stands in for agent-paths focus 3 (One lead, many workers); see agents.ts. */
export function consoleBuild(n: number): Formation {
  const r = mulberry(15);
  const w = new Writer(n);
  consoleWall(w, r, n - Math.floor(n * 0.06));
  pageDust(w, r, n - w.i);
  return w.finish();
}

export const formations: Partial<Record<FormationId, FormationDef>> = { pillars };
