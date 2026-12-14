import { gauss, mulberry, type Rand } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";

export type Pt = [number, number];

// Diagram helpers: shapes are lists of dot stations, so lines read as dotted rather than solid strokes.
export function line(x0: number, y0: number, x1: number, y1: number, step: number): Pt[] {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
  return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
}

export function curve(a: Pt, c: Pt, b: Pt, step: number): Pt[] {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - c[0], b[1] - c[1]);
  const n = Math.max(1, Math.round(len / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  });
}

export function outline(x: number, y: number, w: number, h: number, step: number): Pt[] {
  return [...line(x, y, x + w, y, step), ...line(x + w, y, x + w, y + h, step).slice(1), ...line(x + w, y + h, x, y + h, step).slice(1), ...line(x, y + h, x, y, step).slice(1, -1)];
}

export function fill(x: number, y: number, w: number, h: number, cols: number, rows: number): Pt[] {
  const out: Pt[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push([x + (w * (i + 0.5)) / cols, y + (h * (j + 0.5)) / rows]);
  return out;
}

export function ring(cx: number, cy: number, rad: number, step: number): Pt[] {
  const n = Math.max(6, Math.round((2 * Math.PI * rad) / step));
  return Array.from({ length: n }, (_, i) => [cx + rad * Math.cos((2 * Math.PI * i) / n), cy + rad * Math.sin((2 * Math.PI * i) / n)]);
}

/** Spreads `count` points over the stations round-robin; a tight jitter keeps each station one crisp dot. */
export function emit(w: Writer, r: Rand, at: Pt[], count: number, bright: number, hue: number): void {
  for (let k = 0; k < count && !w.full; k++) {
    const s = at[k % at.length]!;
    w.put(s[0] + gauss(r) * 0.008, s[1] + gauss(r) * 0.008, gauss(r) * 0.01, hue + r() * 0.05, bright * (0.85 + 0.15 * r()), MODE.STATIC);
  }
}

/** Faint ambient dots over the view box, so spare points read as background, not a second shape. */
export function haze(w: Writer, r: Rand, vw: number, vh: number): void {
  while (!w.full) w.put((r() - 0.5) * vw * 1.4, (r() - 0.5) * vh * 1.4, gauss(r) * 0.3, r(), 0.04 + r() * r() * 0.12, MODE.STATIC);
}

/** Evenly spaced stations along a polyline, so a hand-built path reads as one dotted stroke. */
export function along(path: Pt[], step: number): Pt[] {
  const out: Pt[] = [path[0]!];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1]!;
    const [x1, y1] = path[i]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len === 0) continue;
    let d = step - carry;
    for (; d <= len; d += step) out.push([x0 + ((x1 - x0) * d) / len, y0 + ((y1 - y0) * d) / len]);
    carry = len - (d - step);
  }
  return out;
}

export function arc(cx: number, cy: number, rad: number, from: number, to: number, step = 0.05): Pt[] {
  const n = Math.max(2, Math.ceil((Math.abs(to - from) * rad) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  });
}

/**
 * One part of a diagram, shared by its formation and its no-WebGL SVG. `paths` are polylines drawn dotted.
 * `seq` runs a bright head over them: `along` through all paths in turn, `parallel` down every path at once,
 * `each` lighting one whole path at a time.
 */
export interface Group {
  paths: Pt[][];
  step: number;
  share: number;
  bright: number;
  tone: "on" | "mid" | "dim";
  seq?: "along" | "parallel" | "each";
  /** Turns the group's dots about this point, like a rotor seen edge on. */
  spin?: Pt;
}

const HUE = { on: 0, mid: 0.45, dim: 0.95 } as const;

export function drawGroups(w: Writer, r: Rand, n: number, groups: Group[]): void {
  for (const g of groups) {
    const count = Math.floor(n * g.share);
    const hue = HUE[g.tone];
    const at: { p: Pt; u: number }[] = [];
    g.paths.forEach((path, j) => {
      const pts = along(path, g.step);
      pts.forEach((p, i) => at.push({ p, u: g.seq === "each" ? j / g.paths.length : g.seq === "parallel" ? (i / pts.length) * 0.999 : 0 }));
    });
    if (g.seq === "along") at.forEach((s, i) => (s.u = (i / at.length) * 0.999));
    const mode = g.seq ? MODE.SEQUENCE : g.spin ? MODE.ORBIT : MODE.STATIC;
    const [ax, ay] = g.spin ?? [0, 0];
    for (let k = 0; k < count && !w.full; k++) {
      const { p, u } = at[k % at.length]!;
      w.put(p[0] + gauss(r) * 0.008, p[1] + gauss(r) * 0.008, gauss(r) * 0.01, hue + r() * 0.05, g.bright * (0.85 + 0.15 * r()), mode, u, ax, ay, 0);
    }
  }
}

/** A flat, front-facing diagram over a `w` by `h` view; spare dots become haze. */
export function diagram(w: number, h: number, seed: number, groups: Group[]): FormationDef {
  return {
    view: { w, h, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
    build(n, ctx) {
      const r = mulberry(ctx.seed ?? seed);
      const out = new Writer(n);
      drawGroups(out, r, n, groups);
      haze(out, r, w, h);
      return out.finish();
    },
  };
}

/** SVG path data in screen space (y down); CSS draws it dotted with a round-cap dash. */
export const svgPath = (g: Group): string =>
  g.paths.map((p) => p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(3)} ${(-y).toFixed(3)}`).join("")).join("");
