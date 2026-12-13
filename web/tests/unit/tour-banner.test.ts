import { describe, expect, it } from "vitest";
import { FLIGHT, TOWERS, TOWER_PLAN, planToWorld } from "../../src/particles/formations/chicago";
import { flightPoseAhead, lookAt, startFlight, type Stop, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";
import { FOV } from "../../src/particles/view";
import {
  BANNER, bannerPhase, bannerVariant, book, collapsePhase, fitSlot, occluded, placeBanner, projectView, rebook, runTime, slotAt, type Booking,
} from "../../src/particles/tour-banner";

const { grow, open, hold, close, drop, minHold } = BANNER;
const total = grow + open + hold + close + drop;
const stop = (key: string, t0: number, len = 3): Stop => ({ key, pass: "orbit", t0, t1: t0 + len });

describe("banner timeline", () => {
  it("grows the post first, with the box still shut", () => {
    expect(bannerPhase(0)).toEqual({ line: 0, box: 0, alpha: 1 });
    const p = bannerPhase(grow / 2)!;
    expect(p.line).toBeGreaterThan(0);
    expect(p.line).toBeLessThan(1);
    expect(p.box).toBe(0);
  });

  it("opens the box once the post is up, then holds it", () => {
    const p = bannerPhase(grow + open / 2)!;
    expect(p.line).toBe(1);
    expect(p.box).toBeGreaterThan(0);
    expect(p.box).toBeLessThan(1);
    expect(bannerPhase(grow + open + hold / 2)).toEqual({ line: 1, box: 1, alpha: 1 });
  });

  it("collapses the box before the post drops, and is gone after", () => {
    const c = bannerPhase(grow + open + hold + close / 2)!;
    expect(c.line).toBe(1);
    expect(c.box).toBeGreaterThan(0);
    expect(c.box).toBeLessThan(1);
    const d = bannerPhase(grow + open + hold + close + drop / 2)!;
    expect(d.box).toBe(0);
    expect(d.line).toBeGreaterThan(0);
    expect(d.line).toBeLessThan(1);
    expect(bannerPhase(total + 0.01)).toBeNull();
    expect(bannerPhase(-0.01)).toBeNull();
  });

  it("only fades under reduced motion", () => {
    const a = bannerPhase(0.05, hold, true)!;
    expect(a.line).toBe(1);
    expect(a.box).toBe(1);
    expect(a.alpha).toBeGreaterThan(0);
    expect(a.alpha).toBeLessThan(1);
    expect(bannerPhase(total / 2, hold, true)).toEqual({ line: 1, box: 1, alpha: 1 });
  });
});

describe("visibility window", () => {
  const always = () => true;

  it("runs the full sequence for a stop seen throughout", () => {
    const s = fitSlot(4, 8, always)!;
    expect(s.start).toBeCloseTo(4);
    expect(s.hold).toBe(hold);
  });

  it("waits for the roof to come into frame", () => {
    const s = fitSlot(4, 8, (t) => t >= 5.5)!;
    expect(s.start).toBeGreaterThanOrEqual(5.5);
    expect(s.hold).toBe(hold);
  });

  it("shortens the hold when the roof leaves frame mid-sequence", () => {
    const gone = 4 + runTime(2);
    const s = fitSlot(4, 8, (t) => t < gone)!;
    expect(s.hold).toBeLessThan(hold);
    expect(s.hold).toBeGreaterThanOrEqual(minHold);
    expect(s.start + runTime(s.hold)).toBeLessThan(gone);
  });

  it("skips a stop whose window is too short for even the shortest hold", () => {
    expect(fitSlot(4, 8, (t) => t < 4 + runTime(minHold) - 0.2)).toBeNull();
    expect(fitSlot(4, 8, () => false)).toBeNull();
  });

  it("never schedules a banner while its roof is out of frame", () => {
    // Visible in uneven bursts; every scheduled instant must be inside one.
    const fits = (t: number) => Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3) > -0.2;
    for (let from = 0; from < 20; from += 0.7) {
      const s = fitSlot(from, from + 4, fits);
      if (!s) continue;
      for (let t = s.start; t <= s.start + runTime(s.hold); t += 0.01) expect(fits(t), `t=${t}`).toBe(true);
    }
  });

  it("does not start after the stop's latest start", () => {
    expect(fitSlot(4, 6, (t) => t > 7)).toBeNull();
  });
});

describe("bookings", () => {
  const named = (k: string) => k !== "fireworks";
  const stops = [stop("willis", 5), stop("fireworks", 12, 6), stop("hancock", 24), stop("trump", 28, 2)];

  it("books each named stop in order, without overlaps", () => {
    const b = book([], stops, named, () => true, 0, 60);
    const slots = b.filter((x) => x.slot);
    expect(slots.map((x) => x.key)).toEqual(["willis", "hancock", "trump"]);
    for (let i = 1; i < slots.length; i++) expect(slots[i]!.slot!.start).toBeGreaterThan(slots[i - 1]!.slot!.start + runTime(slots[i - 1]!.slot!.hold));
  });

  it("skips a stop whose roof is never seen", () => {
    const b = book([], stops, named, (k) => k !== "hancock", 0, 60);
    expect(b.find((x) => x.key === "hancock")!.slot).toBeNull();
    expect(slotAt(b, 25)).toBeNull();
  });

  it("reports the running banner and its age", () => {
    const b = book([], stops, named, () => true, 0, 60);
    const w = b[0]!.slot!;
    expect(slotAt(b, w.start - 0.01)).toBeNull();
    expect(slotAt(b, w.start + 1)).toMatchObject({ key: "willis", hold });
    expect(slotAt(b, w.start + 1)!.age).toBeCloseTo(1);
    expect(slotAt(b, w.start + total + 0.01)).toBeNull();
  });

  it("only books stops inside the horizon, and keeps a started banner on rebook", () => {
    const b = book([], stops, named, () => true, 0, 10);
    expect(b.map((x) => x.key)).toEqual(["willis"]);
    const w = b[0]!.slot!;
    const kept: Booking[] = rebook(book(b, stops, named, () => true, w.start + 1, 60), w.start + 1);
    expect(kept.map((x) => x.key)).toEqual(["willis"]);
    expect(kept[0]!.slot).toEqual(w);
  });

  it("never starts a rebooked banner in the past", () => {
    const b = book([], stops, named, () => true, 20, 60);
    expect(b.find((x) => x.key === "willis")?.slot ?? null).toBeNull();
    expect(b.find((x) => x.key === "hancock")!.slot!.start).toBeGreaterThanOrEqual(20);
  });
});

describe("booked banners stay in frame along a real tour", () => {
  const cw = 1440, ch = 900, fov = FOV;
  const bounds = { l: 560, t: 80, r: cw - 16, b: ch - 64 };
  const size = { w: 150, h: 34 };
  const view = new Float32Array(16), px = new Float32Array(2);
  const e: V3 = [0, 0, 0], a: V3 = [0, 0, 0];
  const lens = [0.25, 0];
  const top = (k: string) => FLIGHT.landmarks.find((l) => l.key === k)?.label?.top;

  it("has the whole T inside the bounds at every instant of every booked banner", () => {
    for (const seed of [1, 2, 3]) {
      const f = startFlight(FLIGHT, [0, FLIGHT.cruise, 0], [0, 0, 0], mulberry(seed));
      const place = (k: string, t: number) => {
        flightPoseAhead(f, t, e, a);
        lookAt(view, e, a, [0, 1, 0]);
        const p = top(k)!;
        if (!projectView(view, lens, cw, ch, fov, p, px) || occluded(e, p, FLIGHT.screens ?? [])) return null;
        return placeBanner({ x: px[0]!, y: px[1]! }, size, 46, bounds);
      };
      let b: Booking[] = [];
      for (let now = 0; now < 60; now += 5) b = book(b, f.stops, (k) => !!top(k), (k, t) => !!place(k, t), now, 20);
      const slots = b.filter((x) => x.slot);
      expect(slots.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const { key, slot } of slots) {
        for (let t = slot!.start; t <= slot!.start + runTime(slot!.hold); t += 0.02) expect(place(key, t), `${key} t=${t.toFixed(2)}`).not.toBeNull();
      }
    }
  });
});

describe("graceful collapse", () => {
  it("closes the box, then drops the post, from wherever it was", () => {
    const from = { line: 1, box: 1, alpha: 1 };
    const a = collapsePhase(from, close / 2)!;
    expect(a.box).toBeGreaterThan(0);
    expect(a.box).toBeLessThan(1);
    expect(a.line).toBe(1);
    const b = collapsePhase(from, close + drop / 2)!;
    expect(b.box).toBe(0);
    expect(b.line).toBeLessThan(1);
    expect(collapsePhase(from, close + drop + 0.01)).toBeNull();
  });

  it("skips the box close when the box never opened", () => {
    const b = collapsePhase({ line: 0.5, box: 0, alpha: 1 }, drop / 2)!;
    expect(b.line).toBeLessThan(0.5);
    expect(collapsePhase({ line: 0.5, box: 0, alpha: 1 }, drop + 0.01)).toBeNull();
  });
});

describe("variant param", () => {
  it("reads ?banner=a|b|c and falls back to the default", () => {
    expect(bannerVariant("?banner=a")).toBe("a");
    expect(bannerVariant("?banner=b")).toBe("b");
    expect(bannerVariant("?debug&banner=c")).toBe("c");
    const d = bannerVariant("");
    expect(["a", "b", "c"]).toContain(d);
    expect(bannerVariant("?banner=z")).toBe(d);
    expect(bannerVariant("?banner=")).toBe(d);
  });
});

describe("roof anchor", () => {
  it("labels every fly-by landmark with a name", () => {
    for (const lm of FLIGHT.landmarks) expect(lm.label?.name, lm.key).toMatch(/\w/);
  });

  it("sits on the plan centre of the landmark the camera aims at", () => {
    for (const lm of FLIGHT.landmarks) {
      expect(lm.label!.top[0], lm.key).toBeCloseTo(lm.at[0], 6);
      expect(lm.label!.top[2], lm.key).toBeCloseTo(lm.at[2], 6);
    }
  });

  it("adds a height line only where the data has one", () => {
    const sub = (k: string) => FLIGHT.landmarks.find((l) => l.key === k)!.label!.sub;
    expect(sub("willis")).toBe("442 M");
    expect(sub("hancock")).toBe("344 M");
    expect(sub("fountain")).toBeUndefined();
    expect(sub("marina")).toBeUndefined();
  });

  it("puts the towers' foot on the roof, not the pinnacle", () => {
    for (const key of ["willis", "hancock", "trump"]) {
      const i = TOWERS.findIndex((t) => t.key === key);
      const [e, n] = TOWER_PLAN[i]!;
      const lm = FLIGHT.landmarks.find((l) => l.key === key)!;
      expect(lm.label!.top[1], key).toBeCloseTo(planToWorld(e, n, TOWERS[i]!.roofM)[1], 6);
      expect(lm.label!.top[1], key).toBeLessThan(planToWorld(e, n, TOWERS[i]!.pinnacleM)[1]);
    }
  });
});

describe("projection", () => {
  const view = new Float32Array(16);
  lookAt(view, [0, 0, 5], [0, 0, 0], [0, 1, 0]);
  const fov = Math.PI / 4;
  const out = new Float32Array(2);

  it("maps the aim point to the screen centre, shifted by the lens", () => {
    expect(projectView(view, [0, 0], 800, 600, fov, [0, 0, 0], out)).toBe(true);
    expect(out[0]).toBeCloseTo(400);
    expect(out[1]).toBeCloseTo(300);
    projectView(view, [0.5, 0], 800, 600, fov, [0, 0, 0], out);
    expect(out[0]).toBeCloseTo(600);
    projectView(view, [0, 0], 800, 600, fov, [0, 1, 0], out);
    expect(out[1]).toBeLessThan(300);
  });

  it("rejects points behind the camera", () => {
    expect(projectView(view, [0, 0], 800, 600, fov, [0, 0, 8], out)).toBe(false);
  });

  it("hides the anchor behind another tower, not behind its own", () => {
    const solids = [{ x: 0, z: 0, r: 0.5, top: 2 }];
    expect(occluded([0, 1, 5], [0, 1, -5], solids)).toBe(true);
    expect(occluded([0, 5, 5], [0, 1, -5], solids)).toBe(false);
    expect(occluded([0, 1, 5], [0, 2, 0], solids)).toBe(false);
  });
});

describe("placement", () => {
  const bounds = { l: 0, t: 0, r: 1000, b: 800 };
  const size = { w: 120, h: 22 };

  it("centres the box on the post, whose foot is the roof", () => {
    const p = placeBanner({ x: 500, y: 400 }, size, 40, bounds)!;
    expect(p.postX).toBe(500);
    expect(p.footY).toBe(400);
    expect(p.post).toBe(40);
    expect(p.boxX + size.w / 2).toBe(500);
    expect(p.boxY + size.h).toBe(400 - 40);
    expect(p.clamped).toBe(false);
  });

  it("shifts the box inside the bounds but keeps the foot", () => {
    const p = placeBanner({ x: 30, y: 400 }, size, 40, bounds)!;
    expect(p.postX).toBe(30);
    expect(p.boxX).toBe(0);
    expect(p.clamped).toBe(true);
    const q = placeBanner({ x: 965, y: 400 }, size, 40, bounds)!;
    expect(q.boxX + size.w).toBe(1000);
  });

  it("hides rather than hang the box off one end of its post", () => {
    expect(placeBanner({ x: 5, y: 400 }, size, 40, bounds)).toBeNull();
  });

  it("shortens the post under the top edge, and hides when even that fails", () => {
    const p = placeBanner({ x: 500, y: 50 }, size, 40, bounds)!;
    expect(p.boxY).toBe(0);
    expect(p.post).toBe(28);
    expect(placeBanner({ x: 500, y: 20 }, size, 40, bounds)).toBeNull();
  });

  it("hides when the roof is off screen or outside the bounds", () => {
    expect(placeBanner({ x: -10, y: 400 }, size, 40, bounds)).toBeNull();
    expect(placeBanner({ x: 500, y: 900 }, size, 40, bounds)).toBeNull();
    expect(placeBanner({ x: 500, y: 400 }, size, 40, { ...bounds, l: 600 })).toBeNull();
  });
});
