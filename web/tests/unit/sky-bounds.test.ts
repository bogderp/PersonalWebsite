import { describe, expect, it } from "vitest";
import { pushBack } from "../../src/particles/sky-bounds";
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
