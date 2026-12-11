import { describe, expect, it } from "vitest";
import { createGestureTracker } from "../../src/particles/pager";

const feed = (mags: number[], dt = 16) => {
  const t = createGestureTracker();
  return mags.map((m, i) => t(1000 + i * dt, m));
};

describe("pager gesture tracker", () => {
  it("pages once for a swipe and its decaying inertia", () => {
    expect(feed([4, 12, 30, 45, 40, 30, 20, 12, 6, 3, 1]).filter(Boolean)).toHaveLength(1);
  });

  it("catches a gentle second swipe that ramps up mid-inertia", () => {
    const hits = feed([4, 12, 30, 45, 40, 30, 20, 14, 10, 12, 16, 22, 18, 12]);
    expect(hits.filter(Boolean)).toHaveLength(2);
  });

  it("starts a new gesture after a short pause", () => {
    const t = createGestureTracker();
    expect(t(0, 3)).toBe(true);
    expect(t(16, 2)).toBe(false);
    expect(t(150, 2)).toBe(true);
  });
});
