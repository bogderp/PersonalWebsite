import { mulberry } from "../rand";
import type { Formation } from "../types";
import { MODE } from "../writer";

/** A model placed in a two-up grid cell: built at its own size, then scaled by `s` and moved to (x, y). */
export interface Part {
  build: (n: number) => Formation;
  x: number;
  y: number;
  s: number;
}

/** One field drawing several models at once (two-up layout); they share the side's rotation, so they turn as a group. */
export function composite(n: number, parts: Part[]): Formation {
  const pos = new Float32Array(n * 4);
  const aux = new Float32Array(n * 4);
  let o = 0;
  parts.forEach((p, i) => {
    const m = i === parts.length - 1 ? n - o : Math.floor(n / parts.length);
    const f = p.build(m);
    for (let k = 0; k < m; k++) {
      const a = k * 4, b = (o + k) * 4;
      const mode = Math.floor(f.aux[a + 3]!);
      // Page dust lives in page space; FLOW's aux xyz is its far end, so it moves with the model.
      const move = mode !== MODE.FIELD;
      const flow = mode === MODE.FLOW;
      pos[b] = move ? f.pos[a]! * p.s + p.x : f.pos[a]!;
      pos[b + 1] = move ? f.pos[a + 1]! * p.s + p.y : f.pos[a + 1]!;
      pos[b + 2] = move ? f.pos[a + 2]! * p.s : f.pos[a + 2]!;
      pos[b + 3] = f.pos[a + 3]!;
      aux[b] = flow ? f.aux[a]! * p.s + p.x : f.aux[a]!;
      aux[b + 1] = flow ? f.aux[a + 1]! * p.s + p.y : f.aux[a + 1]!;
      aux[b + 2] = flow ? f.aux[a + 2]! * p.s : f.aux[a + 2]!;
      aux[b + 3] = f.aux[a + 3]!;
    }
    o += m;
  });
  // Re-shuffle so each model's dots spread over the texture like a single build's.
  const r = mulberry(7);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    for (let c = 0; c < 4; c++) {
      const a = k * 4 + c, b = j * 4 + c;
      [pos[a], pos[b]] = [pos[b]!, pos[a]!];
      [aux[a], aux[b]] = [aux[b]!, aux[a]!];
    }
  }
  return { pos, aux };
}

/** Two-up grids are 16 x 9 formation units, matching the 16:9 `.two-grid` box two-up.ts lays out. */
export const GRID = { w: 16, h: 9 };
