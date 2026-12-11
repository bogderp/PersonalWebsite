import { describe, expect, it } from "vitest";
import { swoopAt, TURN_AT } from "../../src/particles/swoop";

const from = [0, 0, 50, 10, -14], to = [100, 200, 20, 170, -6];
describe("swoopAt", () => {
  it("covers distance linearly", () => {
    const d = (k: number) => Math.hypot(swoopAt(k, from, to)[0]!, swoopAt(k, from, to)[1]!);
    expect(d(0.5) / d(1)).toBeCloseTo(0.5, 6);
    expect(d(0.25)).toBeCloseTo(d(0.5) / 2, 6);
  });
  it("keeps the start look until the turn begins", () => {
    for (const k of [0, 0.3, TURN_AT]) {
      const r = swoopAt(k, from, to);
      expect(r[3]).toBeCloseTo(10, 6);
      expect(r[4]).toBeCloseTo(-14, 6);
    }
  });
  it("ends on the target pose, turning the short way", () => {
    expect(swoopAt(1, from, to)).toEqual([100, 200, 20, 170, -6]);
    expect(swoopAt(1, [0, 0, 0, 350, 0], [0, 0, 0, 10, 0])[3]).toBeCloseTo(370, 6);
  });
});
