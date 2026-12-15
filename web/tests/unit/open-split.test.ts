import { describe, expect, it } from "vitest";
import { openSplit, rebalance, type Shares } from "../../src/particles/formations/open-split";

const start: Shares = { sky: 0.3, name: 0.6, dust: 0.1 };
const cents = (s: Shares) => Math.round((s.sky + s.name + s.dust) * 100);

describe("opening split", () => {
  it("defaults to 60% name, 30% skyline, 10% dust", () => {
    const s = openSplit();
    expect([s.name, s.sky]).toEqual([0.6, 0.3]);
    expect(s.dust).toBeCloseTo(0.1);
  });

  it("never lets the three shares exceed 1", () => {
    for (const sky of [0, 0.5, 1, 5]) {
      for (const name of [0, 0.6, 1, 5]) {
        const s = openSplit({ sky, name });
        expect(s.sky + s.name + s.dust).toBeCloseTo(1);
        expect(s.dust).toBeGreaterThanOrEqual(0);
      }
    }
    expect(openSplit({ sky: 0.7, name: 0.8 }).name).toBeCloseTo(0.3);
  });
});

describe("rebalance", () => {
  it("leaves the defaults alone when the moved slider stays put", () => {
    expect(rebalance(start, "sky", 0.3, null)).toEqual(start);
  });

  it("splits the change between two free sliders in proportion to what they hold", () => {
    expect(rebalance(start, "sky", 0.4, null)).toEqual({ sky: 0.4, name: 0.51, dust: 0.09 });
  });

  it("falls back to an equal split when both free sliders are at zero", () => {
    expect(rebalance({ sky: 1, name: 0, dust: 0 }, "sky", 0.5, null)).toEqual({ sky: 0.5, name: 0.25, dust: 0.25 });
  });

  it("moves only the unlocked slider and keeps the locked one", () => {
    const r = rebalance(start, "sky", 0.45, "dust");
    expect(r).toEqual({ sky: 0.45, name: 0.45, dust: 0.1 });
  });

  it("stops the moved slider where the locked share leaves no room", () => {
    const r = rebalance(start, "sky", 1, "dust");
    expect(r).toEqual({ sky: 0.9, name: 0, dust: 0.1 });
  });

  it("ignores a move on a locked slider", () => {
    expect(rebalance(start, "name", 0.2, "name")).toBe(start);
  });

  it("sums to exactly 1.00 after any move", () => {
    for (let to = 0; to <= 100; to += 7) {
      for (const k of ["sky", "name", "dust"] as const) {
        for (const lk of [null, "dust", "name", "sky"] as const) {
          const r = rebalance({ sky: 0.33, name: 0.34, dust: 0.33 }, k, to / 100, lk);
          expect(cents(r)).toBe(100);
          for (const v of Object.values(r)) expect(v).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
