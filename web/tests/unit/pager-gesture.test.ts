import { describe, expect, it } from "vitest";
import { createGestureTracker } from "../../src/particles/pager";

/** Feeds wheel magnitudes at ~60 Hz and counts the gestures the tracker reports. */
const count = (...runs: { mags: number[]; at?: number }[]) => {
  const t = createGestureTracker();
  let n = 0;
  let clock = 0;
  for (const r of runs) {
    clock = r.at ?? clock;
    for (const m of r.mags) {
      if (t(clock, m)) n++;
      clock += 16;
    }
  }
  return n;
};
const decay = (from: number, steps: number) => Array.from({ length: steps }, (_, i) => Math.max(1, Math.round(from * 0.9 ** i)));

describe("pager gesture tracker", () => {
  it("counts a light short flick once", () => {
    expect(count({ mags: [2, 3, 2, 1] })).toBe(1);
  });

  it("counts a long hard swipe with wobble and a long inertia tail once", () => {
    const hard = [5, 20, 45, 30, 50, 35, 60, 40, 55, 70, 50, 62, 45, 30, 22, 26, 18, 12, 14];
    expect(count({ mags: [...hard, ...decay(60, 90)] })).toBe(1);
  });

  it("counts a second swipe that starts while the first one's inertia is still decaying", () => {
    expect(count({ mags: [...[10, 40, 60], ...decay(60, 40), ...[12, 25, 40, 50], ...decay(50, 30)] })).toBe(2);
  });

  it("counts a swipe after a pause even if it is gentle", () => {
    expect(count({ mags: [10, 40, 30, 20] }, { mags: [2, 3], at: 2000 })).toBe(2);
  });

  it("counts a fast spin of a notched mouse wheel once", () => {
    expect(count({ mags: [100, 100, 100, 100, 100, 100] })).toBe(1);
  });
});
