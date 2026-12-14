import { describe, expect, it } from "vitest";
import { seededRandom } from "../../src/particles/testhooks";

describe("seededRandom", () => {
  it("repeats the same sequence for one seed", () => {
    const a = seededRandom("3");
    const b = seededRandom("3");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("differs across seeds and stays in [0, 1)", () => {
    const a = seededRandom("1")();
    expect(a).not.toBe(seededRandom("2")());
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });
  it("falls back to Math.random without a seed", () => {
    expect(seededRandom(null)).toBe(Math.random);
  });
});
