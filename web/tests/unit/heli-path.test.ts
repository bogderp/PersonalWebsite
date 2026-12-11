import { describe, expect, it } from "vitest";
import { heliPose, tiltFor, type HeliLoop } from "../../src/particles/heli-path";

const L: HeliLoop = { e: 500, n: -300, a: 500, b: 250, h: 170, lap: 60 };
const wrap = (d: number) => ((d + 540) % 360) - 180;

describe("heliPose", () => {
  it("is a closed loop: one lap returns to the start pose", () => {
    const a = heliPose(L, 0), b = heliPose(L, L.lap);
    expect(Math.hypot(a.e - b.e, a.n - b.n)).toBeLessThan(1e-6);
    expect(wrap(a.hdg - b.hdg)).toBeCloseTo(0, 6);
    expect(a.bank).toBeCloseTo(b.bank, 6);
  });
  it("has no jump at the seam", () => {
    const a = heliPose(L, L.lap - 0.01), b = heliPose(L, L.lap + 0.01);
    expect(Math.hypot(a.e - b.e, a.n - b.n)).toBeLessThan(1);
    expect(Math.abs(wrap(a.hdg - b.hdg))).toBeLessThan(1);
  });
  it("points its nose along the direction of travel", () => {
    for (const t of [0, 7, 19, 31, 44, 58]) {
      const p = heliPose(L, t), q = heliPose(L, t + 0.01);
      const want = (Math.atan2(q.e - p.e, q.n - p.n) * 180) / Math.PI;
      expect(Math.abs(wrap(p.hdg - want))).toBeLessThan(0.5);
    }
  });
  it("banks into the turn and stays within its limit", () => {
    for (let t = 0; t < L.lap; t += 1) expect(Math.abs(heliPose(L, t).bank)).toBeLessThanOrEqual(14);
    expect(heliPose(L, 0).bank).toBeGreaterThan(0);
    expect(heliPose(L, 30).bank).toBeGreaterThan(0);
  });
  it("holds its altitude", () => expect(heliPose(L, 12).h).toBe(170));
  it("leans nose-down on its lap, more where it flies faster", () => {
    expect(heliPose(L, 0).tilt).toBeGreaterThan(0);
    expect(tiltFor(160)).toBeGreaterThan(tiltFor(40));
    expect(tiltFor(-40)).toBeCloseTo(-tiltFor(40), 9);
    expect(tiltFor(1e5)).toBeLessThanOrEqual(26);
  });
});
