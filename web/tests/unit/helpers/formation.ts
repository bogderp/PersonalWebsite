import { expect } from "vitest";
import type { FormationDef } from "../../../src/particles/types";
import { MODE } from "../../../src/particles/writer";

const isDust = (p: number[], aux: number[]) => {
  const mode = Math.floor(aux[3]! + 1e-4);
  return mode === MODE.FIELD || (mode === 0 && Math.floor(p[3]!) <= 6);
};

// Bounds are 1.5x the view's half extents; depth uses the larger of the two.
// Ambient dust (static, dim) may span the whole page, so only the x/y box skips it.
export function expectWellFormed(def: FormationDef, n: number): void {
  const a = def.build(n, { seed: 7 });
  expect(a.pos).toHaveLength(n * 4);
  expect(a.aux).toHaveLength(n * 4);
  const hx = 0.75 * def.view.w;
  const hy = 0.75 * def.view.h;
  const hz = 0.75 * Math.max(def.view.w, def.view.h);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const p = Array.from(a.pos.subarray(o, o + 4));
    const x = Array.from(a.aux.subarray(o, o + 4));
    expect([...p, ...x].every(Number.isFinite), `point ${i} is finite`).toBe(true);
    if (!isDust(p, x)) {
      expect(Math.abs(p[0]!), `point ${i} x`).toBeLessThanOrEqual(hx);
      expect(Math.abs(p[1]!), `point ${i} y`).toBeLessThanOrEqual(hy);
    }
    expect(Math.abs(p[2]!), `point ${i} z`).toBeLessThanOrEqual(hz);
    expect([...p, ...x].some((v) => v !== 0), `point ${i} was written`).toBe(true);
  }
  const b = def.build(n, { seed: 7 });
  expect(Array.from(b.pos)).toEqual(Array.from(a.pos));
  expect(Array.from(b.aux)).toEqual(Array.from(a.aux));
}
