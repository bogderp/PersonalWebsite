import { describe, expect, it } from "vitest";
import { pairsFor } from "../../src/particles/palette";

const acts = [
  { dark: ["#ff7a59", "#8a6bff"], light: ["#c2410c", "#4c2fb8"] },
  { dark: ["#2ee6a8", "#3aa8ff"], light: ["#0f766e", "#1d4ed8"] },
] as const;

describe("pairsFor", () => {
  it("story keeps each act's pair for the theme as rgb floats", () => {
    const p = pairsFor("dark", "story", acts);
    expect(p).toHaveLength(2);
    [1, 122 / 255, 89 / 255].forEach((v, i) => expect(p[0]![0]![i]).toBeCloseTo(v, 5));
    [58 / 255, 168 / 255, 1].forEach((v, i) => expect(p[1]![1]![i]).toBeCloseTo(v, 5));
    expect(pairsFor("light", "story", acts)[0]![0]![0]).toBeCloseTo(194 / 255);
  });
  it("night replaces every pair with one shared pair and story keeps the act pairs", () => {
    const night = pairsFor("dark", "night", acts);
    expect(night).toHaveLength(2);
    expect(Array.from(night[0]![0]!)).toEqual(Array.from(night[1]![0]!));
    expect(Array.from(night[0]![0]!)).not.toEqual(Array.from(pairsFor("dark", "story", acts)[0]![0]!));
    expect(Array.from(pairsFor("light", "night", acts)[0]![0]!)).not.toEqual(Array.from(night[0]![0]!));
  });
});
