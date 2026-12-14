import { gauss, type Rand } from "../rand";
import { MODE, type Writer } from "../writer";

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
