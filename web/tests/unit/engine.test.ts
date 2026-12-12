import { describe, expect, it } from "vitest";
import { substeps } from "../../src/particles/engine";

describe("substeps", () => {
  it.each([
    [1 / 240, 1, 1 / 240],
    [1 / 120, 1, 1 / 120],
    [1 / 60, 1, 1 / 60],
    [0.0175, 1, 0.0175],
    [1 / 40, 2, 1 / 80],
    [1 / 30, 2, 1 / 60],
    [1 / 20, 3, 1 / 60],
  ])("splits dt %f into %i steps of %f", (dt, steps, h) => {
    expect(substeps(dt)).toEqual({ steps, h: expect.closeTo(h, 6) });
  });
  it("clamps a long gap to 1/20 s", () => {
    expect(substeps(30)).toEqual({ steps: 3, h: expect.closeTo(1 / 60, 6) });
  });
  it("takes no steps for a zero or negative dt", () => {
    expect(substeps(0)).toEqual({ steps: 0, h: 0 });
    expect(substeps(-1)).toEqual({ steps: 0, h: 0 });
  });
  it.each([1 / 60, 1 / 30, 1 / 20])("steps the stiffest sim spring stably at dt %f", (dt) => {
    // simFrag's spring: k = 26 * 1.4 at the top of its range, damping 2 * sqrt(k) * 0.62, symplectic Euler.
    const k = 36.4, c = 2 * Math.sqrt(k) * 0.62;
    const release = (h: number, n: number) => {
      let x = 1, v = 0, low = 1;
      for (let i = 0; i < n; i++) { v += (-k * x - c * v) * h; x += v * h; low = Math.min(low, x); }
      return { low, x };
    };
    const { steps, h } = substeps(dt);
    const coarse = release(h, Math.round(3 / h)), fine = release(1 / 2000, 6000);
    expect(Math.abs(coarse.low - fine.low)).toBeLessThan(0.015);
    expect(Math.abs(coarse.x)).toBeLessThan(1e-3);
    expect(steps).toBeLessThanOrEqual(3);
  });
});
