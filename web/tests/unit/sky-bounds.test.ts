import { describe, expect, it } from "vitest";
import { enterAlong, pushBack } from "../../src/particles/sky-bounds";
import { SKY_BOUNDS as B } from "../../src/particles/sky-protocol";

describe("pushBack", () => {
  it("leaves a point inside the soft zone alone", () => {
    expect(pushBack(100, -200, 300, 0.016)).toEqual([100, -200, 300]);
  });
  it("pulls east back toward the edge and never past it", () => {
    const [e] = pushBack(B.e[1] - 100, 0, 100, 0.1);
    expect(e).toBeLessThan(B.e[1] - 100);
    expect(e).toBeGreaterThan(B.e[1] - B.soft - 1);
  });
  it("pulls the west and south edges toward the inside", () => {
    const [e, n] = pushBack(B.e[0] + 50, B.n[0] + 50, 100, 0.1);
    expect(e).toBeGreaterThan(B.e[0] + 50);
    expect(n).toBeGreaterThan(B.n[0] + 50);
  });
  it("pulls the north edge and the ceiling down", () => {
    const [, n, h] = pushBack(0, B.n[1] - 10, B.softCeiling + 50, 0.1);
    expect(n).toBeLessThan(B.n[1] - 10);
    expect(h).toBeLessThan(B.softCeiling + 50);
  });
  it("hard-clamps far outside the box in one step", () => {
    expect(pushBack(1e6, -1e6, 1e6, 0)).toEqual([B.e[1], B.n[0], B.ceiling]);
  });
  it("pulls harder the deeper the point is", () => {
    const shallow = 10 - (B.e[1] - B.soft + 10 - pushBack(B.e[1] - B.soft + 10, 0, 0, 0.05)[0]);
    const deep = 200 - (B.e[1] - B.soft + 200 - pushBack(B.e[1] - B.soft + 200, 0, 0, 0.05)[0]);
    expect(deep / 200).toBeLessThan(shallow / 10);
  });
  it("survives NaN and a bad dt", () => {
    const r = pushBack(NaN, Infinity, NaN, NaN);
    expect(r.every(Number.isFinite)).toBe(true);
  });
});

describe("enterAlong", () => {
  it("leaves a point already inside alone", () => {
    expect(enterAlong(100, -200, 300, [1, 0, 0])).toEqual([100, -200, 300]);
  });
  it("slides a far-out eye along its sight line into the box, not sideways", () => {
    const [e, n, h] = enterAlong(47_000, -8700, 2500, [-0.98, 0.2, -0.05]);
    const t = (47_000 - e) / 0.98;
    expect(e).toBeCloseTo(B.e[1] - B.soft);
    expect(n).toBeCloseTo(-8700 + 0.2 * t);
    expect(h).toBeCloseTo(2500 - 0.05 * t);
    expect(n).toBeGreaterThan(B.n[0] + B.soft);
    expect(h).toBeLessThan(B.softCeiling);
  });
  it("keeps the start when the sight line misses the box", () => {
    expect(enterAlong(1e5, 0, 100, [1, 0, 0])).toEqual([1e5, 0, 100]);
  });
});
