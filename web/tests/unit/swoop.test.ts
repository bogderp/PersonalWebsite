import { describe, expect, it } from "vitest";
import { approachS, CHASE_BACK, CHASE_UP, chaseAt, DOOR_M, orbitDeg, swoopAt } from "../../src/particles/swoop";

const from = [0, -2000, 300, 10, -14], to = [0, 0, 170, 90, -6];
// Heading 90 (east): the starboard door is DOOR_M south of the craft.
const door = [0, -DOOR_M, 170];

describe("swoopAt", () => {
  it("flies a straight line to the side door at constant speed", () => {
    const at = (k: number) => swoopAt(k, from, to, 0.6);
    const d = (k: number) => Math.hypot(at(k)[0]! - from[0]!, at(k)[1]! - from[1]!, at(k)[2]! - from[2]!);
    expect(d(0.3) / d(0.6)).toBeCloseTo(0.5, 6);
    at(0.6).slice(0, 3).forEach((v, i) => expect(v).toBeCloseTo(door[i]!, 6));
  });
  it("keeps the start look at k=0 and faces the craft from the door", () => {
    expect(swoopAt(0, from, to, 0.6)[3]).toBeCloseTo(10, 6);
    const r = swoopAt(0.6, from, to, 0.6);
    expect(r[3]).toBeCloseTo(0, 6);
    expect(r[4]).toBeCloseTo(0, 6);
  });
  it("turns from facing the craft to its heading while stepping aboard", () => {
    const mid = swoopAt(0.8, from, to, 0.6);
    expect(mid[3]).toBeCloseTo(45, 6);
    expect(swoopAt(1, from, to, 0.6)).toEqual([0, 0, 170, 90, -6]);
  });
  it("gives far starts longer approaches, within bounds", () => {
    expect(approachS(100)).toBe(1.8);
    expect(approachS(4000)).toBeGreaterThan(approachS(1000));
    expect(approachS(1e6)).toBe(4);
  });
});

describe("chaseAt", () => {
  it("ends CHASE_BACK off the craft's right side, looking at it", () => {
    const r = chaseAt(1, from, to);
    expect(r[0]).toBeCloseTo(0, 6);
    expect(r[1]).toBeCloseTo(-CHASE_BACK, 6);
    expect(r[2]).toBeCloseTo(170 + CHASE_UP, 6);
    expect(r[3]).toBeCloseTo(0, 6);
    expect(r[4]).toBeLessThan(0);
  });
  it("orbits gently from the side to the tail", () => {
    expect(orbitDeg(0)).toBe(90);
    expect(orbitDeg(1)).toBe(180);
    expect(orbitDeg(0.1) - 90).toBeLessThan(orbitDeg(0.5) - orbitDeg(0.4));
  });
});
