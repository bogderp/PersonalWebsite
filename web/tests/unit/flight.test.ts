import { describe, expect, it } from "vitest";
import { flightPose, lookAt, planStops, startFlight, type Flight, type FlightSpec, type V3 } from "../../src/particles/flight";
import { FLIGHT } from "../../src/particles/formations/chicago";
import { mulberry } from "../../src/particles/rand";

const spec: FlightSpec = {
  landmarks: ["a", "b", "c", "d", "e", "f"].map((key, i) => ({ key, at: [Math.cos(i) * 4, 0.5, Math.sin(i) * 4] as V3, eyeY: 1, reach: 0.6 })),
  cruise: 2,
  floor: 0.1,
  perRoute: 3,
  near: 3,
};
const fly = (seed: number) => startFlight(spec, [0, 3, 28], [0, 0, 0], mulberry(seed));
const pose = (f: Flight, t: number) => {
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
    expect(pose(f, 0).eye).toEqual([0, 3, 28]);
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

  it("passes beside each landmark, not through it", () => {
    for (const seed of [4, 5, 6, 7, 8]) {
      const f = fly(seed);
      const first = spec.landmarks.find((l) => l.key === f.route[0])!;
      let closest = Infinity;
      for (let t = 0; t < f.stops[0]!.t1; t += 0.02) {
        const { eye } = pose(f, t);
        closest = Math.min(closest, Math.hypot(eye[0] - first.at[0], eye[1] - first.at[1], eye[2] - first.at[2]));
      }
      expect(closest).toBeGreaterThan(0.3);
      expect(closest).toBeLessThan(1.6);
    }
  });

  const tour = (seed: number, secs: number) => {
    const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
    const stops = [...f.stops];
    for (let t = 0; t < secs; t += 0.5) {
      pose(f, t);
      for (const s of f.stops) if (!stops.includes(s)) stops.push(s);
    }
    return { f, stops };
  };

  it("weights the next stop by distance, so Adler to Hancock is rare and never revisits the last four", () => {
    let fromAdler = 0, toHancock = 0, toShedd = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const { stops } = tour(seed, 240);
      for (let i = 1; i < stops.length; i++) {
        expect(stops[i]!.key).not.toBe(stops[i - 1]!.key);
        for (let k = 2; k <= Math.min(4, i); k++) expect(stops[i]!.key).not.toBe(stops[i - k]!.key);
        if (stops[i - 1]!.key !== "adler") continue;
        fromAdler++;
        if (stops[i]!.key === "hancock") toHancock++;
        if (stops[i]!.key === "shedd") toShedd++;
      }
    }
    expect(fromAdler).toBeGreaterThan(100);
    expect(toHancock / fromAdler).toBeLessThan(0.06);
    expect(toShedd).toBeGreaterThan(toHancock * 4);
  });

  it("watches the fireworks for 5 to 8 s from the fountain or beside Hancock, aimed at the bursts", () => {
    const watch = FLIGHT.watch!;
    const from = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const { f, stops } = tour(seed, 200);
      for (const s of stops.filter((x) => x.key === "fireworks")) {
        expect(s.pass).toBe("watch");
        expect(s.t1 - s.t0).toBeGreaterThanOrEqual(5);
        expect(s.t1 - s.t0).toBeLessThanOrEqual(8);
        from.add(s.from!);
        const v = watch.vantages[s.from!]!;
        const g = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
        for (let t = 0; t <= s.t1; t += 0.25) {
          const { eye, aim } = pose(g, t);
          if (t < s.t0) continue;
          expect(Math.hypot(eye[0] - v[0], eye[2] - v[2])).toBeLessThan(0.3);
          expect(Math.hypot(aim[0] - watch.aim[0], aim[1] - watch.aim[1], aim[2] - watch.aim[2])).toBeLessThan(0.05);
        }
        void f;
      }
    }
    expect(from).toEqual(new Set([0, 1]));
  });

  it("varies the pass type and keeps the view turning calmly", () => {
    const passes = new Set<string>();
    const rates: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
      let head = NaN;
      for (let t = 6; t < 150; t += 0.1) {
        const { eye, aim } = pose(f, t);
        const h = Math.atan2(aim[2] - eye[2], aim[0] - eye[0]);
        if (!Number.isNaN(head)) rates.push((Math.abs(Math.atan2(Math.sin(h - head), Math.cos(h - head))) * 180) / Math.PI / 0.1);
        head = h;
      }
      for (const s of f.stops) passes.add(s.pass);
    }
    expect(passes.size).toBeGreaterThanOrEqual(5);
    rates.sort((a, b) => a - b);
    expect(rates[Math.floor(rates.length / 2)]).toBeLessThan(30);
  });

  it("lifts passes over the towers, so the eye rarely sits inside one", () => {
    const share = (spec: FlightSpec) => {
      let inside = 0;
      let total = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const f = startFlight(spec, [0, 3, 28], [0, 0, 0], mulberry(seed));
        for (let t = 0; t < 150; t += 0.1, total++) {
          const { eye } = pose(f, t);
          if (FLIGHT.solids!.some((s) => eye[1] < s.top && Math.hypot(eye[0] - s.x, eye[2] - s.z) < s.r)) inside++;
        }
      }
      return inside / total;
    };
    const lifted = share(FLIGHT);
    expect(lifted).toBeLessThan(0.005);
    expect(lifted).toBeLessThan(share({ ...FLIGHT, solids: [] }) * 0.5);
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

describe("planned routes", () => {
  it("open on a tall landmark, the wheel, the fountain or the fireworks, and the flight follows the plan", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planStops(FLIGHT, mulberry(seed), 3);
      expect(FLIGHT.openers).toContain(plan[0]!.key);
      const f = startFlight(FLIGHT, [0, 5, 20], [0, 0, 0], mulberry(seed + 1000), plan);
      expect(f.route.slice(0, 3)).toEqual(plan.map((c) => c.key));
    }
  });
  it("opens on the favourite stop at about its odds", () => {
    const fav = FLIGHT.favourite!;
    let hits = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const first = planStops(FLIGHT, mulberry(seed), 3)[0]!;
      if (first.key === fav.key && first.from === fav.from) hits++;
    }
    expect(hits / 400).toBeGreaterThan(fav.odds - 0.08);
    expect(hits / 400).toBeLessThan(fav.odds + 0.15);
  });
  it("passes a faced landmark only from its front, never top-down", () => {
    const art = FLIGHT.landmarks.find((l) => l.key === "art")!;
    const face = art.face!;
    for (let seed = 1; seed <= 40; seed++) {
      const at = { key: "art", at: art.at, lm: art };
      const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed), [at]);
      const keys = (f as unknown as { keys: { eye: V3; lm?: string; t: number }[] }).keys.filter((k) => k.lm === "art");
      const stop = f.stops.find((s) => s.key === "art")!;
      expect(face.passes).toContain(stop.pass);
      for (const k of keys.filter((k) => k.t >= stop.t0)) {
        const [vx, vz] = [k.eye[0] - art.at[0], k.eye[2] - art.at[2]];
        const off = (Math.acos((vx * face.dir[0] + vz * face.dir[1]) / Math.hypot(vx, vz)) * 180) / Math.PI;
        expect(off).toBeLessThan(face.arc + 10);
      }
    }
  });
});

describe("stop cooldown", () => {
  it("never revisits within 6 stops and usually waits about 12", () => {
    const gaps: number[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const keys = planStops(FLIGHT, mulberry(seed), 60).map((c) => c.key);
      keys.forEach((k, i) => {
        const j = keys.slice(0, i).lastIndexOf(k);
        if (j >= 0) gaps.push(i - j);
      });
    }
    gaps.sort((a, b) => a - b);
    expect(gaps[0]).toBeGreaterThan(6);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeGreaterThanOrEqual(11);
  });
});
