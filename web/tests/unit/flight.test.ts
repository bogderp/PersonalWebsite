import { describe, expect, it } from "vitest";
import { flightPose, lookAt, startFlight, type FlightSpec, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";

const spec: FlightSpec = {
  landmarks: ["a", "b", "c", "d", "e", "f"].map((key, i) => ({ key, at: [Math.cos(i) * 4, 0.5, Math.sin(i) * 4] as V3, eyeY: 1, reach: 0.6 })),
  cruise: 2,
  floor: 0.1,
  anchors: [[0, 0.5, 0]],
  home: [0, 0.5, 0],
  box: [-100, 100, -100, 100],
  obstacles: [],
  perRoute: 3,
};
const fly = (seed: number) => startFlight(spec, [0, 3, 28], [0, 0, 0], mulberry(seed));
const pose = (f: ReturnType<typeof fly>, t: number) => {
  const eye: V3 = [0, 0, 0];
  const aim: V3 = [0, 0, 0];
  flightPose(f, t, eye, aim);
  return { eye, aim };
};

describe("flight", () => {
  it("visits three distinct landmarks per route and picks different routes per seed", () => {
    const routes = new Set([1, 2, 3, 4, 5, 6].map((s) => fly(s).route.join()));
    expect(routes.size).toBeGreaterThan(3);
    for (const r of routes) expect(new Set(r.split(",")).size).toBe(3);
  });

  it("starts at the given pose and keeps flying past the first route without repeating a landmark back to back", () => {
    const f = fly(9);
    pose(f, 0).eye.forEach((v, i) => expect(v).toBeCloseTo([0, 3, 28][i]!, 9));
    let prev = pose(f, 0).eye;
    for (let t = 0.05; t < 120; t += 0.05) {
      const { eye } = pose(f, t);
      expect(Math.hypot(eye[0] - prev[0], eye[1] - prev[1], eye[2] - prev[2])).toBeLessThan(0.6);
      expect(eye[1]).toBeGreaterThanOrEqual(0.1);
      prev = eye;
    }
    expect(f.route.length).toBeGreaterThan(9);
    for (let i = 1; i < f.route.length; i++) expect(f.route[i]).not.toBe(f.route[i - 1]);
  });

  it("holds a steady cruise speed past the entry dive, across route handovers", () => {
    const f = fly(5);
    const speeds: number[] = [];
    let prev = pose(f, 12).eye;
    for (let t = 12.05; t < 120; t += 0.05) {
      const { eye } = pose(f, t);
      speeds.push(Math.hypot(eye[0] - prev[0], eye[1] - prev[1], eye[2] - prev[2]) / 0.05);
      prev = eye;
    }
    expect(f.route.length).toBeGreaterThan(6);
    expect(Math.min(...speeds)).toBeGreaterThan(0.5);
    expect(Math.max(...speeds)).toBeLessThan(2);
  });

  it("passes beside each landmark, not through it", () => {
    const f = fly(4);
    const first = spec.landmarks.find((l) => l.key === f.route[0])!;
    let closest = Infinity;
    for (let t = 0; t < 8; t += 0.02) {
      const { eye } = pose(f, t);
      closest = Math.min(closest, Math.hypot(eye[0] - first.at[0], eye[2] - first.at[2]));
    }
    expect(closest).toBeGreaterThan(0.3);
    expect(closest).toBeLessThan(1.2);
  });

  it("builds a view matrix that puts the aim straight ahead", () => {
    const m = new Float32Array(16);
    lookAt(m, [1, 2, 3], [4, 0, -1], [0, 1, 0]);
    const p = [4, 0, -1];
    const z = m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!;
    const x = m[0]! * p[0]! + m[4]! * p[1]! + m[8]! * p[2]! + m[12]!;
    const y = m[1]! * p[0]! + m[5]! * p[1]! + m[9]! * p[2]! + m[13]!;
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(0, 5);
    expect(z).toBeCloseTo(-Math.hypot(3, 2, 4), 5);
  });
});
