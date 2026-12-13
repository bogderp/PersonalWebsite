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
  // Heading 90 (east): front is +e, behind -e, left +n, right -n.
  const starts: Record<string, number[]> = {
    front: [1200, 0, 250, -90, -10],
    behind: [-1200, 0, 250, 90, -10],
    left: [0, 1200, 250, 180, -10],
    right: [0, -1200, 250, 0, -10],
    above: [-50, 40, 1400, 90, -80],
    diagonal: [900, 900, 200, 180, -5],
  };
  const R_MIN = 0.95 * Math.hypot(CHASE_BACK, CHASE_UP);
  const N = 240;
  const samples = (f: number[]) => Array.from({ length: N + 1 }, (_, i) => chaseAt(i / N, f, to));

  it("ends behind the craft at chase distance, looking at it", () => {
    const r = chaseAt(1, from, to);
    expect(r[0]).toBeCloseTo(-CHASE_BACK, 6);
    expect(r[1]).toBeCloseTo(0, 6);
    expect(r[2]).toBeCloseTo(170 + CHASE_UP, 6);
    expect(r[3]).toBeCloseTo(90, 6);
  });
  for (const [name, f] of Object.entries(starts)) {
    it(`never comes closer than R_min to the craft from the ${name}`, () => {
      const d = samples(f).map((p) => Math.hypot(p[0]! - to[0]!, p[1]! - to[1]!, p[2]! - to[2]!));
      expect(Math.min(...d)).toBeGreaterThanOrEqual(R_MIN);
    });
    it(`turns smoothly, never flipping, from the ${name}`, () => {
      const s = samples(f);
      const steps = s.slice(1).map((p, i) => Math.abs(p[3]! - s[i]![3]!));
      expect(Math.max(...steps)).toBeLessThan(6);
    });
  }
  it("approaches on the side it starts on", () => {
    const mid = chaseAt(0.4, starts.left!, to);
    expect(mid[1]).toBeGreaterThan(CHASE_BACK);
  });
  it("keeps clear of a craft that flies on during the approach", () => {
    let min = Infinity;
    for (let i = 0; i <= N; i++) {
      const t = [0, 0 + 60 * (i / N) * 2.3 * 0.5, 170, 90 + 40 * (i / N), -6];
      const p = chaseAt(i / N, starts.left!, t);
      min = Math.min(min, Math.hypot(p[0]! - t[0]!, p[1]! - t[1]!, p[2]! - t[2]!));
    }
    expect(min).toBeGreaterThanOrEqual(R_MIN);
  });
  it("orbits gently from the side to the tail", () => {
    expect(orbitDeg(0)).toBe(90);
    expect(orbitDeg(1)).toBe(180);
    expect(orbitDeg(0.1) - 90).toBeLessThan(orbitDeg(0.5) - orbitDeg(0.4));
  });
});
