import { describe, expect, it } from "vitest";
import { pairsFor } from "../../src/particles/palette";

const acts = [
  ["#ff7a59", "#8a6bff"],
  ["#2ee6a8", "#3aa8ff"],
] as const;

describe("pairsFor", () => {
  it("story keeps each act's pair as rgb floats", () => {
    const p = pairsFor("story", acts);
    expect(p).toHaveLength(2);
    [1, 122 / 255, 89 / 255].forEach((v, i) => expect(p[0]![0]![i]).toBeCloseTo(v, 5));
    [58 / 255, 168 / 255, 1].forEach((v, i) => expect(p[1]![1]![i]).toBeCloseTo(v, 5));
  });
  it("night replaces every pair with one shared pair and story keeps the act pairs", () => {
    const night = pairsFor("night", acts);
    expect(night).toHaveLength(2);
    expect(Array.from(night[0]![0]!)).toEqual(Array.from(night[1]![0]!));
    expect(Array.from(night[0]![0]!)).not.toEqual(Array.from(pairsFor("story", acts)[0]![0]!));
  });
});
