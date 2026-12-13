import { describe, expect, it } from "vitest";
import { bookWatch, cutToWatch, dropWatch, flightPose, flyNext, flightStop, lookAt, planStops, startFlight, type Flight, type FlightSpec, type V3 } from "../../src/particles/flight";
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
  it("open on a tall landmark, the wheel or the fountain, and the flight follows the plan", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planStops(FLIGHT, mulberry(seed), 3);
      expect(FLIGHT.openers).toContain(plan[0]!.key);
      const f = startFlight(FLIGHT, [0, 5, 20], [0, 0, 0], mulberry(seed + 1000), plan);
      expect(f.route.slice(0, 3)).toEqual(plan.map((c) => c.key));
    }
  });
  it("opens on the favourite stop at about its odds", () => {
    const fav = { key: "a", odds: 0.6 };
    const s2 = { ...spec, favourite: fav };
    let hits = 0;
    for (let seed = 1; seed <= 400; seed++) if (planStops(s2, mulberry(seed), 3)[0]!.key === fav.key) hits++;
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

describe("fireworks booking", () => {
  const watch = FLIGHT.watch!;
  const near = (a: V3, b: V3, d: number) => Math.hypot(a[0] - b[0], a[2] - b[2]) < d;

  it("never picks the fireworks in the rotation between shows", () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(planStops(FLIGHT, mulberry(seed), 80).some((c) => c.key === "fireworks")).toBe(false);
      const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
      for (let t = 0; t < 300; t += 1) pose(f, t);
      expect(f.route).not.toContain("fireworks");
    }
  });

  it("cutToWatch puts the camera at the vantage at once and holds to the end", () => {
    const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(4));
    expect(cutToWatch(f, 20, 100)).toBe(true);
    const e = pose(f, 20).eye;
    const v = watch.vantages[0]!;
    expect(Math.hypot(e[0] - v[0], e[1] - v[1], e[2] - v[2])).toBeLessThan(0.01);
    expect(f.stops.find((s) => s.key === "fireworks")!.t1).toBeGreaterThanOrEqual(100);
  });

  it("cuts the current leg without a jump, reaches a vantage within the lead and holds until the show ends", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
      const now = 20 + seed * 3.7;
      let before = pose(f, now - 0.02).eye;
      const at = pose(f, now).eye;
      const until = now + 12 + 80;
      expect(bookWatch(f, now, until)).toBe(true);
      const moved = pose(f, now).eye;
      expect(Math.hypot(moved[0] - at[0], moved[1] - at[1], moved[2] - at[2])).toBeLessThan(0.01);
      const st = f.stops.find((s) => s.key === "fireworks")!;
      expect(st.pass).toBe("watch");
      expect(st.t0).toBeLessThanOrEqual(now + 12);
      expect(st.t1).toBeGreaterThanOrEqual(until);
      expect(st.t1).toBeLessThan(until + 3);
      const v = watch.vantages[st.from!]!;
      for (let t = now; t < st.t1 + 30; t += 0.05) {
        const { eye, aim } = pose(f, t);
        expect(Math.hypot(eye[0] - before[0], eye[1] - before[1], eye[2] - before[2])).toBeLessThan(0.6);
        before = eye;
        if (t >= st.t0 && t <= st.t1) {
          expect(near(eye, v, 0.3)).toBe(true);
          expect(Math.hypot(aim[0] - watch.aim[0], aim[1] - watch.aim[1], aim[2] - watch.aim[2])).toBeLessThan(0.05);
          expect(flightStop(f, t)!.key).toBe("fireworks");
        }
      }
      // Then the tour resumes on landmarks.
      const after = f.stops.filter((s) => s.t0 > st.t1);
      expect(after.length).toBeGreaterThan(0);
      for (const s of after) expect(s.key).not.toBe("fireworks");
    }
  });

  it("books at the very start of a flight, and only once per call", () => {
    const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(2));
    pose(f, 0);
    expect(bookWatch(f, 0, 60)).toBe(true);
    expect(f.stops[0]!.key).toBe("fireworks");
    expect(f.stops[0]!.t0).toBeLessThan(10);
    expect(f.stops.filter((s) => s.key === "fireworks").length).toBe(1);
  });

  it("refuses without a watch in the spec", () => {
    const f = fly(1);
    expect(bookWatch(f, 1, 50)).toBe(false);
  });
});

describe("studio fly-to", () => {
  it("makes the picked landmark the next stop without a jump under the camera", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(seed));
      const now = 15 + seed * 2.3;
      pose(f, now);
      const at = pose(f, now).eye;
      const lm = FLIGHT.landmarks[seed % FLIGHT.landmarks.length]!;
      flyNext(f, now, { key: lm.key, at: lm.at, lm });
      const moved = pose(f, now).eye;
      expect(Math.hypot(moved[0] - at[0], moved[1] - at[1], moved[2] - at[2])).toBeLessThan(0.01);
      const next = f.stops.filter((s) => s.t1 > now);
      // The leg under way may finish first; the pick comes straight after it.
      expect(next.slice(0, 2).map((s) => s.key)).toContain(lm.key);
    }
  });

  it("drops a booked watch that has not started yet", () => {
    const f = startFlight(FLIGHT, [0, 3, 28], [0, 0, 0], mulberry(3));
    pose(f, 10);
    bookWatch(f, 10, 200);
    dropWatch(f, 10.5);
    for (let t = 10.5; t < 120; t += 1) pose(f, t);
    expect(f.stops.filter((s) => s.t0 > 25).map((s) => s.key)).not.toContain("fireworks");
  });
});
