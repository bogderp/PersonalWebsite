import { describe, expect, it } from "vitest";
import { heliHit, nextSpeedStep, stickVector } from "../../src/particles/pilot-touch";

describe("stickVector", () => {
  it("is zero inside the dead zone", () => {
    expect(stickVector(5, -5, 70)).toEqual({ x: 0, y: 0 });
    expect(stickVector(0, 0, 70)).toEqual({ x: 0, y: 0 });
  });
  it("ramps from zero at the dead zone's edge", () => {
    const v = stickVector(0, -70 * 0.6, 70, 0.2);
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeCloseTo(0.5);
  });
  it("clamps to the unit circle however far the finger goes", () => {
    const v = stickVector(900, -900, 70);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
    expect(v.x).toBeGreaterThan(0);
    expect(v.y).toBeGreaterThan(0);
  });
  it("pushes up the screen as forward (y up) and right as strafe", () => {
    expect(stickVector(0, -70, 70).y).toBeCloseTo(1);
    expect(stickVector(70, 0, 70).x).toBeCloseTo(1);
    expect(stickVector(0, 70, 70).y).toBeCloseTo(-1);
  });
});

describe("heliHit", () => {
  const h = { x: 200, y: 300, r: 30 };
  it("hits inside the drawn radius with slack and misses beyond", () => {
    expect(heliHit(h, 200, 300, false)).toBe(true);
    expect(heliHit(h, 200 + 34, 300, false)).toBe(true);
    expect(heliHit(h, 200 + 40, 300, false)).toBe(false);
  });
  it("gives a mouse a 24px radius so a drifting speck can be clicked", () => {
    const tiny = { x: 100, y: 100, r: 3 };
    expect(heliHit(tiny, 100 + 23, 100, false)).toBe(true);
    expect(heliHit(tiny, 100 + 26, 100, false)).toBe(false);
  });
  it("gives a finger a 48px radius when the craft is tiny", () => {
    const tiny = { x: 100, y: 100, r: 4 };
    expect(heliHit(tiny, 100 + 47, 100, true)).toBe(true);
    expect(heliHit(tiny, 100 + 52, 100, true)).toBe(false);
    expect(heliHit(tiny, 100 + 28, 100, false)).toBe(false);
  });
});

describe("nextSpeedStep", () => {
  it("cycles 1x, 2x, 4x and wraps", () => {
    expect(nextSpeedStep(1)).toBe(2);
    expect(nextSpeedStep(2)).toBe(4);
    expect(nextSpeedStep(4)).toBe(1);
  });
  it("falls back to the first step after an unknown value", () => expect(nextSpeedStep(3)).toBe(1));
});
