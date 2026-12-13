// Two-up screens turn each model on its own: the pointer-down spot picks a cell and only that model takes the drag.
// Cell order must match shaders.ts cellOf (and so pivotOf).
import { TRIO_LAYOUTS, TRIO_NAMES } from "./formations/trio-layout";
import { dragStep, type DragInput, type DragState } from "./input";

/** Model centres in 16 x 9 grid units (y up) for a shader group code; empty for one model. */
export function cellPivots(group: number): [number, number][] {
  const g = group % 10;
  if (g === 2) return [[4, 2.25], [-4, -2.25]];
  if (g === 3) return [-1, 0, 1].map((c) => [(c * 16) / 3, 2.25]);
  const slots = g >= 4 ? TRIO_LAYOUTS[TRIO_NAMES[g - 4]!] : undefined;
  return slots ? slots.map((s) => [s.x, s.y]) : [];
}

/** Nearest model to a grid point, -1 when there is none. */
export function cellAt(gx: number, gy: number, pivots: [number, number][]): number {
  let best = -1, d = Infinity;
  pivots.forEach(([x, y], i) => {
    const e = (gx - x) ** 2 + (gy - y) ** 2;
    if (e < d) [best, d] = [i, e];
  });
  return best;
}

/** Screen px to grid units, for a grid centred at world (ox, oy) with `scale` world units per grid unit. */
export function gridPoint(x: number, y: number, cw: number, ch: number, k: number, ox: number, oy: number, scale: number): [number, number] {
  return [((x - cw / 2) * k - ox) / scale, ((ch / 2 - y) * k - oy) / scale];
}

const atRest = (s: DragState, swing: boolean) =>
  Math.abs(s.yawVel) + Math.abs(s.pitchVel) + Math.abs(s.pitch) < 1e-5 && (!swing || Math.abs(s.yaw) < 1e-5);

/** Feeds the pointer to cell `grab` only; the rest coast on their own inertia. */
export function stepCells(cells: DragState[], grab: number, i: DragInput, dt: number): DragState[] {
  const free = { ...i, dx: 0, dy: 0, held: false };
  return cells.map((s, c) => (c === grab ? dragStep(s, i, dt) : atRest(s, i.swing) ? s : dragStep(s, free, dt)));
}
