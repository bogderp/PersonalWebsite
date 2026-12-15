import { describe, expect, it } from "vitest";
import { openSplit } from "../../src/particles/formations/open-split";

describe("opening split", () => {
  it("defaults to 60% name, 30% skyline, 10% dust", () => {
    const s = openSplit();
    expect([s.name, s.sky]).toEqual([0.6, 0.3]);
    expect(s.dust).toBeCloseTo(0.1);
  });

  it("clamps each slider to its range", () => {
    expect(openSplit({ sky: 0.01, name: 0.5 }).sky).toBe(0.1);
    expect(openSplit({ sky: 0.3, name: 0.01 }).name).toBe(0.2);
    expect(openSplit({ sky: 0.3, name: 0.99 }).name).toBeCloseTo(0.7);
  });

  it("never lets the three shares exceed 1", () => {
    for (const sky of [0.1, 0.5, 0.7, 5]) {
      for (const name of [0.2, 0.6, 0.8, 5]) {
        const s = openSplit({ sky, name });
        expect(s.sky + s.name + s.dust).toBeCloseTo(1);
        expect(s.dust).toBeGreaterThanOrEqual(-1e-9);
      }
    }
    expect(openSplit({ sky: 0.7, name: 0.8 }).name).toBeCloseTo(0.3);
  });
});
