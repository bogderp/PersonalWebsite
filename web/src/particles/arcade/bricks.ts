// Turns a formation's static particles, as drawn on screen, into round bricks (one per grid cell).
import type { ScreenMap } from "../types";

export interface Brick {
  x: number;
  y: number;
  color: string;
}
export interface Field {
  bricks: Brick[];
  radius: number;
}

const TARGET = 150;

/** Pure: thins projected points (x, y, colour) to roughly TARGET cells and keeps them above `floor`. */
export function thin(pts: { x: number; y: number; color: string }[], w: number, floor: number): Field {
  if (!pts.length) return { bricks: [], radius: 0 };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of pts) [x0, x1, y0, y1] = [Math.min(x0, p.x), Math.max(x1, p.x), Math.min(y0, p.y), Math.max(y1, p.y)];
  const cell = Math.max(16, Math.min(44, Math.sqrt(((x1 - x0) * (y1 - y0)) / TARGET) || 24));
  const seen = new Map<string, Brick>();
  for (const p of pts) {
    if (p.x < 0 || p.x > w) continue;
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`;
    if (!seen.has(key)) seen.set(key, { x: (Math.floor(p.x / cell) + 0.5) * cell, y: (Math.floor(p.y / cell) + 0.5) * cell, color: p.color });
  }
  const bricks = [...seen.values()];
  const lift = Math.max(0, Math.max(...bricks.map((b) => b.y)) - floor);
  for (const b of bricks) b.y -= lift;
  return { bricks, radius: cell * 0.42 };
}

export function sample(map: ScreenMap, w: number, h: number): Field {
  const pts: { x: number; y: number; color: string }[] = [];
  const out = new Float32Array(2);
  const n = map.pos.length / 4;
  const stride = Math.max(1, Math.floor(n / 40000));
  for (let i = 0; i < n; i += stride) {
    const mode = Math.floor(map.aux[i * 4 + 3]!);
    if (mode !== 0 && mode !== 18) continue;
    map.project(map.pos[i * 4]!, map.pos[i * 4 + 1]!, map.pos[i * 4 + 2]!, out);
    if (out[1]! < 0 || out[1]! > h) continue;
    const wv = map.pos[i * 4 + 3]!;
    const hue = wv - Math.floor(wv);
    const lum = 0.45 + 0.55 * (Math.floor(wv) / 15);
    const c = [0, 1, 2].map((k) => Math.round(255 * Math.min(1, (map.c0[k]! + (map.c1[k]! - map.c0[k]!) * hue) * lum + (map.dark ? 0 : 0))));
    pts.push({ x: out[0]!, y: out[1]!, color: `rgb(${c[0]},${c[1]},${c[2]})` });
  }
  return thin(pts, w, h * 0.55);
}
