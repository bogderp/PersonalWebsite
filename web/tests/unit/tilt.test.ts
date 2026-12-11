import { describe, expect, it } from "vitest";
import { TILT_GAIN, TILT_MAX, tiltSmooth, tiltTarget } from "../../src/particles/tilt";

const D = (Math.PI / 180) * TILT_GAIN;

describe("tiltTarget", () => {
  it("reads the entry pose as neutral at any angle", () => {
    expect(tiltTarget({ beta: 70, gamma: -12 }, { beta: 70, gamma: -12 })).toEqual({ yaw: 0, pitch: 0 });
  });
  it("maps degrees from the entry pose with gain", () => {
    const t = tiltTarget({ beta: 60, gamma: 0 }, { beta: 70, gamma: -10 });
    expect(t.pitch).toBeCloseTo(10 * D);
    expect(t.yaw).toBeCloseTo(-10 * D);
  });
  it("clamps large swings", () => {
    const t = tiltTarget({ beta: 0, gamma: 0 }, { beta: -80, gamma: 80 });
    expect(t.yaw).toBe(TILT_MAX);
    expect(t.pitch).toBe(-TILT_MAX);
  });
  it("wraps across the gamma seam", () => {
    expect(tiltTarget({ beta: 0, gamma: 89 }, { beta: 0, gamma: -89 }).yaw).toBeCloseTo(2 * D);
  });
});

describe("tiltSmooth", () => {
  it("eases toward the target without overshooting", () => {
    let c = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 5; i++) c = tiltSmooth(c, { yaw: 0.4, pitch: 0 }, 1 / 60);
    expect(c.yaw).toBeGreaterThan(0);
    expect(c.yaw).toBeLessThan(0.4);
    for (let i = 0; i < 300; i++) c = tiltSmooth(c, { yaw: 0.4, pitch: 0 }, 1 / 60);
    expect(c.yaw).toBeCloseTo(0.4, 3);
  });
});
