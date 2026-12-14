import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PARAMS } from "../../src/particles/debug-registry";
import { FLIGHT, POI_PLAN, formations, planToWorld } from "../../src/particles/formations/chicago";
import { flightPoseAhead, lookAt, startFlight, type Flight, type Stop, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";
import { FOV } from "../../src/particles/view";
import * as tb from "../../src/particles/tour-banner";
import {
  BANNER, arrived, attachAt, bannerPhase, book, candidates, collapsePhase, faded, fitSlot, fits, focusWindow, layTag, occluded, pickClear, pickTag, projectView, rebook, runTime, slotAt, widen,
  type Anchor, type Booking, type Bounds, type Pick,
} from "../../src/particles/tour-banner";

const { grow, open, hold, close, drop, minHold, lead } = BANNER;
const total = runTime(hold);
const stop = (key: string, t0: number, len = 3): Stop => ({ key, pass: "orbit", t0, t1: t0 + len });
const M = { post: 46, run: 44, rise: 40, lead: 36 };
const PM = { post: 34, run: 30, rise: 30, lead: 26 };
const size = { w: 150, h: 34 };
const T: Anchor = { kind: "t", at: -1, dir: 1 };
const got = (p: Pick) => {
  if (!("slot" in p)) throw new Error(`skipped: ${p.skip}`);
  return p;
};

describe("tag timeline", () => {
  it("draws the leader first, with the box still shut", () => {
    expect(bannerPhase(0)).toEqual({ line: 0, box: 0, alpha: 1 });
    const p = bannerPhase(grow / 2)!;
    expect(p.line).toBeGreaterThan(0);
    expect(p.line).toBeLessThan(1);
    expect(p.box).toBe(0);
  });

  it("opens the box once the leader is drawn, then holds it", () => {
    const p = bannerPhase(grow + open / 2)!;
    expect(p.line).toBe(1);
    expect(p.box).toBeGreaterThan(0);
    expect(p.box).toBeLessThan(1);
    expect(bannerPhase(grow + open + hold / 2)).toEqual({ line: 1, box: 1, alpha: 1 });
  });

  it("closes the box before the leader retracts, and is gone after", () => {
    const c = bannerPhase(grow + open + hold + close / 2)!;
    expect(c.line).toBe(1);
    expect(c.box).toBeGreaterThan(0);
    const d = bannerPhase(grow + open + hold + close + drop / 2)!;
    expect(d.box).toBe(0);
    expect(d.line).toBeGreaterThan(0);
    expect(d.line).toBeLessThan(1);
    expect(bannerPhase(total + 0.01)).toBeNull();
    expect(bannerPhase(-0.01)).toBeNull();
  });

  it("only fades under reduced motion", () => {
    const a = bannerPhase(0.05, hold, true)!;
    expect([a.line, a.box]).toEqual([1, 1]);
    expect(a.alpha).toBeGreaterThan(0);
    expect(a.alpha).toBeLessThan(1);
  });
});

describe("leader shapes", () => {
  const foot = { x: 600, y: 400 };
  const overlaps = (t: ReturnType<typeof layTag>, r = 6) => foot.x + r > t.bx && foot.x - r < t.bx + t.w && foot.y + r > t.by && foot.y - r < t.by + t.h;

  it("T: a vertical post from the roof, box centred on its top", () => {
    const t = layTag(T, foot, size, M);
    expect(t.path).toEqual([600, 400, 600, 354]);
    expect(t.bx + t.w / 2).toBe(600);
    expect(t.by + t.h).toBe(354);
  });

  it("elbow: runs sideways from the foot, then turns up into the box's bottom middle", () => {
    for (const dir of [1, -1] as const) {
      const t = layTag({ kind: "elbow", at: 0, dir }, foot, size, M);
      const ex = 600 + dir * (M.run + size.w / 2);
      expect(t.path).toEqual([600, 400, ex, 400, ex, 400 - M.rise]);
      expect(t.by + t.h).toBe(400 - M.rise);
      expect(t.bx + t.w / 2).toBe(ex);
      expect(overlaps(t)).toBe(false);
    }
  });

  it("side: a horizontal leader into the box's near edge, box centred on it", () => {
    for (const dir of [1, -1] as const) {
      const t = layTag({ kind: "side", at: 0, dir }, foot, size, M);
      const ex = 600 + dir * M.lead;
      expect(t.path).toEqual([600, 400, ex, 400]);
      expect(t.by + t.h / 2).toBe(400);
      if (dir > 0) expect(t.bx).toBe(ex);
      else expect(t.bx + t.w).toBe(ex);
      expect(overlaps(t)).toBe(false);
    }
  });

  it("on a narrow screen an elbow shortens its run but still meets the box's bottom middle", () => {
    const b: Bounds = { l: 24, t: 0, r: 351, b: 800 };
    const wide = { w: 211, h: 36 };
    for (const dir of [1, -1] as const) {
      const t = layTag({ kind: "elbow", at: 0, dir }, { x: 200, y: 600 }, wide, PM, b);
      const ex = t.path[t.path.length - 2]!;
      expect(attachAt(t)).toBeCloseTo(0.5);
      expect(dir * (ex - 200)).toBeGreaterThanOrEqual(PM.run);
      if (fits(t, b)) expect(t.bx).toBeGreaterThanOrEqual(b.l);
    }
    // A T never slides off its post; when it can't fit, another anchor is chosen.
    expect(attachAt(layTag(T, { x: 40, y: 600 }, wide, PM, b))).toBeCloseTo(0.5);
    expect(layTag(T, foot, size, M, { l: 0, t: 0, r: 1440, b: 900 })).toEqual(layTag(T, foot, size, M));
  });

  it("fits only when the foot and the whole box are inside the bounds", () => {
    const b: Bounds = { l: 0, t: 0, r: 1000, b: 800 };
    expect(fits(layTag(T, foot, size, M), b)).toBe(true);
    expect(fits(layTag(T, { x: 600, y: 60 }, size, M), b)).toBe(false);
    expect(fits(layTag({ kind: "side", at: 0, dir: 1 }, { x: 900, y: 400 }, size, M), b)).toBe(false);
    expect(fits(layTag({ kind: "side", at: 0, dir: -1 }, { x: 900, y: 400 }, size, M), b)).toBe(true);
    expect(fits(layTag(T, { x: 600, y: 900 }, size, M), b)).toBe(false);
  });
});

describe("anchor choice", () => {
  const always = () => true;

  it("lists the roof T first, then elbows, then side leaders, the side away from the copy first", () => {
    const c = candidates(2, 1);
    expect(c[0]).toEqual(T);
    const kinds = c.map((a) => a.kind);
    expect(kinds.lastIndexOf("elbow")).toBeLessThan(kinds.indexOf("side"));
    expect(c.find((a) => a.kind === "elbow")!.dir).toBe(1);
    expect(candidates(2, -1).find((a) => a.kind === "side")!.dir).toBe(-1);
    expect(c.filter((a) => a.kind !== "t")).toHaveLength(2 * 2 * 2);
  });

  it("takes the T when the roof is seen", () => {
    expect(got(pickTag(4, 10, candidates(2, 1), always)).anchor).toEqual(T);
  });

  it("drops to an elbow on the body when the roof is off frame", () => {
    const p = got(pickTag(4, 10, candidates(2, 1), (a) => a.kind !== "t"));
    expect(p.anchor).toMatchObject({ kind: "elbow", at: 0, dir: 1 });
    expect(p.slot.hold).toBe(hold);
  });

  it("uses a horizontal side leader when no elbow fits, on the side with room", () => {
    const p = got(pickTag(4, 10, candidates(2, 1), (a) => a.kind === "side" && a.dir === -1));
    expect(p.anchor).toMatchObject({ kind: "side", dir: -1 });
  });

  it("prefers a later anchor that holds the full time over an earlier one that would be cut short", () => {
    const p = got(pickTag(4, 10, candidates(2, 1), (a, t) => (a.kind === "t" ? t < 4 + runTime(minHold) + 0.1 : true)));
    expect(p.anchor.kind).toBe("elbow");
    expect(p.slot.hold).toBe(hold);
  });

  it("skips with a reason when nothing fits or the window is too short", () => {
    expect(pickTag(4, 10, candidates(2, 1), () => false)).toEqual({ skip: "hidden" });
    expect(pickTag(4, 4 + runTime(minHold) - 0.2, candidates(2, 1), always)).toEqual({ skip: "short" });
  });
});

describe("focus window", () => {
  it("runs from just before the camera arrives until it leaves", () => {
    const s = stop("willis", 10, 4);
    expect(focusWindow(s)).toEqual([10 - lead, 14]);
  });

  it("waits until the camera has closed on the landmark before the lead starts", () => {
    // Eye distance falls from 3 to 1 over the second before arrival at t0 = 10.
    const dist = (t: number) => (t >= 10 ? 1 : 1 + 2 * (10 - t));
    expect(arrived(9, 10, dist)).toBeGreaterThanOrEqual(9.85);
    expect(arrived(9, 10, dist)).toBeLessThanOrEqual(10);
    expect(arrived(9, 10, () => 1)).toBe(9);
  });

  it("fits the whole sequence inside the window, centred in it", () => {
    const s = fitSlot(4, 12, () => true)!;
    expect(s.hold).toBe(hold);
    expect(s.start + total).toBeLessThanOrEqual(12 + 1e-9);
    expect(Math.abs(s.start - 4 - (12 - (s.start + total)))).toBeLessThanOrEqual(0.06);
  });

  it("shortens the hold to the window, never past it", () => {
    const s = fitSlot(4, 4 + runTime(2), () => true)!;
    expect(s.hold).toBeCloseTo(2, 1);
    expect(s.start + runTime(s.hold)).toBeLessThanOrEqual(4 + runTime(2) + 1e-9);
  });

  it("never schedules an instant where the tag would not fit", () => {
    const ok = (t: number) => Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3) > -0.2;
    for (let from = 0; from < 20; from += 0.7) {
      const s = fitSlot(from, from + 6, ok);
      if (!s) continue;
      for (let t = s.start; t <= s.start + runTime(s.hold); t += 0.01) expect(ok(t), `t=${t}`).toBe(true);
    }
  });

  it("books each named stop inside its own focus window, never into the next transit", () => {
    const stops = [stop("willis", 5), stop("fireworks", 12, 6), stop("hancock", 24), stop("trump", 30, 2)];
    const b = book([], stops, (k) => k !== "fireworks", (...a) => pickTag(a[1], a[2], [T], () => true), 0, 60);
    const tagged = b.filter((x) => x.slot);
    expect(tagged.map((x) => x.key)).toEqual(["willis", "hancock", "trump"]);
    for (const x of tagged) {
      const s = stops.find((y) => y.key === x.key)!;
      expect(x.slot!.start).toBeGreaterThanOrEqual(s.t0 - lead - 1e-9);
      expect(x.slot!.start + runTime(x.slot!.hold)).toBeLessThanOrEqual(s.t1 + 1e-9);
      expect(x.anchor).toEqual(T);
    }
  });

  it("records why a stop went untagged", () => {
    const b = book([], [stop("willis", 5)], () => true, () => ({ skip: "hidden" }), 0, 60);
    expect(b[0]).toMatchObject({ key: "willis", slot: null, skip: "hidden" });
  });

  it("reports the running tag with its anchor, and keeps it on rebook", () => {
    const stops = [stop("willis", 5, 5)];
    const b = book([], stops, () => true, (...a) => pickTag(a[1], a[2], [T], () => true), 0, 60);
    const w = b[0]!.slot!;
    expect(slotAt(b, w.start - 0.01)).toBeNull();
    expect(slotAt(b, w.start + 1)).toMatchObject({ key: "willis", hold, anchor: T });
    expect(rebook(b, w.start + 1)).toEqual(b);
    expect(rebook(b, w.start - 1)).toEqual([]);
  });

  it("drops the running tag when the route is cut and its stop is gone", () => {
    const b = book([], [stop("adler", 5, 5)], () => true, (...a) => pickTag(a[1], a[2], [T], () => true), 0, 60);
    const t = b[0]!.slot!.start + 1;
    expect(slotAt(b, t)).not.toBeNull();
    const cut = book(b, [stop("fireworks", 5, 20)], (k) => k !== "fireworks", () => ({ skip: "hidden" }), t, 60);
    expect(slotAt(cut, t)).toBeNull();
  });

  it("hides a tag whose dots are fading at the near plane", () => {
    expect(faded(1, 0.4)).toBe(false);
    expect(faded(0.2, 0.4)).toBe(true);
  });
});

describe("graceful collapse", () => {
  it("closes the box, then retracts the leader, from wherever it was", () => {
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
});

describe("one look", () => {
  it("has no ?banner variants left", () => {
    expect(PARAMS.some((p) => p.name === "banner")).toBe(false);
    expect("bannerVariant" in tb).toBe(false);
    expect(readFileSync(new URL("../../src/styles/global.css", import.meta.url), "utf8")).not.toMatch(/data-variant/);
  });
});

describe("projection", () => {
  const view = new Float32Array(16);
  lookAt(view, [0, 0, 5], [0, 0, 0], [0, 1, 0]);
  const out = new Float32Array(2);

  it("maps the aim point to the screen centre, shifted by the lens", () => {
    expect(projectView(view, [0, 0], 800, 600, Math.PI / 4, [0, 0, 0], out)).toBe(true);
    expect(out[0]).toBeCloseTo(400);
    expect(out[1]).toBeCloseTo(300);
    projectView(view, [0.5, 0], 800, 600, Math.PI / 4, [0, 0, 0], out);
    expect(out[0]).toBeCloseTo(600);
  });

  it("rejects points behind the camera, and anchors behind another tower", () => {
    expect(projectView(view, [0, 0], 800, 600, Math.PI / 4, [0, 0, 8], out)).toBe(false);
    const solids = [{ x: 0, z: 0, r: 0.5, top: 2 }];
    expect(occluded([0, 1, 5], [0, 1, -5], solids)).toBe(true);
    expect(occluded([0, 5, 5], [0, 1, -5], solids)).toBe(false);
    expect(occluded([0, 1, 5], [0, 2, 0], solids)).toBe(false);
  });
});

// The full-detail build appends each landmark's own dots after the city's, then shuffles with mulberry(99).
const bin = readFileSync(new URL("../../src/particles/data/chicago.bin", import.meta.url));
const data = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
function landmarkDots(): Map<string, Float32Array> {
  const n = 512 * 512, per = Math.floor(320 * 320 * 0.1);
  const shuf = formations.chicago!.build(n, { seed: 7, data, full: true } as never).pos as Float32Array;
  const idx = Int32Array.from({ length: n }, (_, i) => i);
  const r = mulberry(99);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    [idx[k], idx[j]] = [idx[j]!, idx[k]!];
  }
  const at = new Int32Array(n);
  for (let k = 0; k < n; k++) at[idx[k]!] = k;
  const start = n - FLIGHT.landmarks.length * per;
  return new Map(FLIGHT.landmarks.map((l, li) => {
    const p = new Float32Array(per * 3);
    for (let i = 0; i < per; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = shuf[at[start + li * per + i]! * 4 + c]!;
    return [l.key, p];
  }));
}

/** Share of tour-like sightlines (3 elevations x 12 bearings) through `p` that pass within 8 m of the landmark's dots. */
function onSilhouette(p: V3, dots: Float32Array): number {
  const R = 8 * 0.0026;
  let good = 0, tot = 0;
  for (const el of [15, 35, 60]) for (let az = 0; az < 360; az += 30, tot++) {
    const ce = Math.cos((el * Math.PI) / 180), v = [ce * Math.cos((az * Math.PI) / 180), Math.sin((el * Math.PI) / 180), ce * Math.sin((az * Math.PI) / 180)];
    let c = 0;
    for (let i = 0; i < dots.length && c < 3; i += 3) {
      const dx = dots[i]! - p[0], dy = dots[i + 1]! - p[1], dz = dots[i + 2]! - p[2];
      const t = dx * v[0]! + dy * v[1]! + dz * v[2]!;
      if ((dx - t * v[0]!) ** 2 + (dy - t * v[1]!) ** 2 + (dz - t * v[2]!) ** 2 < R * R) c++;
    }
    if (c >= 3) good++;
  }
  return good / tot;
}

describe("anchors sit on the landmark's own dots", () => {
  const dots = landmarkDots();

  it("gives every landmark a name, a roof anchor and body anchors, highest first", () => {
    for (const lm of FLIGHT.landmarks) {
      expect(lm.label?.name, lm.key).toMatch(/\w/);
      expect(lm.label!.body.length, lm.key).toBeGreaterThan(0);
      const ys = lm.label!.body.map((p) => p[1]);
      expect([...ys].sort((a, b) => b - a), lm.key).toEqual(ys);
    }
  });

  it("puts every foot on the building's silhouette from tour-like views", () => {
    for (const lm of FLIGHT.landmarks) {
      // The fountain's jet is animated water: its dots are placed by the shader, not the build.
      const pts = lm.key === "fountain" ? lm.label!.body : [lm.label!.top, ...lm.label!.body];
      for (const p of pts) expect(onSilhouette(p, dots.get(lm.key)!), `${lm.key} ${p.map((v) => v.toFixed(3))}`).toBeGreaterThanOrEqual(0.9);
    }
  }, 60_000);

  it("roots Soldier Field's T on the turf at the bowl's centre and Wrigley's on the south building, not the street", () => {
    const sf = FLIGHT.landmarks.find((l) => l.key === "soldier")!.label!.top;
    const bowl = planToWorld(917 + 63 * Math.sin(0.09), -2123 - 63 * Math.cos(0.09), 0);
    expect(Math.hypot(sf[0] - bowl[0], sf[2] - bowl[2]) / 0.0026).toBeLessThan(4);
    const wr = FLIGHT.landmarks.find((l) => l.key === "wrigley")!.label!.top;
    const gap = planToWorld(POI_PLAN.wrigley[0]!, POI_PLAN.wrigley[1]!, 0);
    expect(Math.hypot(wr[0] - gap[0], wr[2] - gap[2]) / 0.0026).toBeGreaterThan(40);
  });
});

it("never shows a tag for less than a second", () => {
  expect(minHold).toBeGreaterThanOrEqual(1);
});

describe("every named stop gets a tag along real tours", () => {
  const e: V3 = [0, 0, 0], a: V3 = [0, 0, 0];
  const view = new Float32Array(16), px = new Float32Array(2);
  const label = (k: string) => FLIGHT.landmarks.find((l) => l.key === k)?.label;
  const widths = [
    { cw: 1440, ch: 900, lens: [0.48, 0], back: 1, bounds: { l: 740, t: 80, r: 1424, b: 836 }, m: M, cw8: 8.5, h: 34, away: 1 as const, min: 1 },
    { cw: 1024, ch: 768, lens: [0.48, 0], back: 1.5, bounds: { l: 552, t: 76, r: 1008, b: 704 }, m: M, cw8: 8.5, h: 34, away: 1 as const, min: 1 },
    // Tablet portrait: the stacked copy leaves a strip under it, so the camera aims there and pulls back (director stripLens).
    { cw: 768, ch: 900, lens: [0, -0.77], back: 5, bounds: { l: 16, t: 758, r: 752, b: 836 }, m: M, cw8: 8.5, h: 34, away: 1 as const, min: 1 },
    { cw: 375, ch: 812, lens: [0, -0.36], back: 1.8, bounds: { l: 16, t: 390, r: 359, b: 748 }, m: { post: 34, run: 30, rise: 30, lead: 26 }, cw8: 7.2, h: 30, away: 1 as const, min: 1 },
  ];

  for (const W of widths) {
    it(`tags every named stop at w${W.cw}, each tag inside the bounds at every instant`, () => {
      let named = 0, tagged = 0;
      const skips: string[] = [];
      for (const seed of Array.from({ length: 12 }, (_, i) => i + 1)) {
        const f: Flight = startFlight(FLIGHT, [0, FLIGHT.cruise, 0], [0, 0, 0], mulberry(seed));
        const lay = (key: string, an: Anchor, t: number) => {
          const pull = flightPoseAhead(f, t, e, a);
          for (let c = 0; c < 3; c++) e[c] = a[c]! + (e[c]! - a[c]!) * (1 + (W.back - 1) * pull);
          lookAt(view, e, a, [0, 1, 0]);
          const lb = label(key)!, p = an.at < 0 ? lb.top : lb.body[an.at]!;
          if (!projectView(view, W.lens, W.cw, W.ch, FOV, p, px)) return null;
          const t2 = layTag(an, { x: px[0]!, y: px[1]! }, { w: lb.name.length * W.cw8 + 28, h: W.h }, W.m, an.wide ? widen(W.bounds, W.cw, W.ch) : W.bounds);
          return fits(t2, an.wide ? widen(W.bounds, W.cw, W.ch) : W.bounds) ? t2 : null;
        };
        const plan = (key: string, an: Anchor, t: number) => {
          if (!lay(key, an, t)) return false;
          const lb = label(key)!;
          return occluded(e, an.at < 0 ? lb.top : lb.body[an.at]!, FLIGHT.screens ?? []) ? ("occ" as const) : true;
        };
        let b: Booking[] = [];
        const seen = new Map<string, Booking>();
        for (let now = 0; now < 90; now += 1) {
          const near = (s: Stop) => (t: number) => {
            const at = FLIGHT.landmarks.find((l) => l.key === s.key)!.at;
            flightPoseAhead(f, t, e, a);
            return Math.hypot(e[0] - at[0], e[1] - at[1], e[2] - at[2]);
          };
          b = book(b, f.stops, (k) => !!label(k), (s, from, until) => pickClear(arrived(from, s.t0, near(s)), until, candidates(label(s.key)!.body.length, W.away), (an, t) => plan(s.key, an, t), Math.max(from, f.stops[f.stops.indexOf(s) - 1]?.t1 ?? -Infinity)), now, 20);
          for (const x of b) seen.set(`${x.key}@${x.t0}`, x);
        }
        for (const x of seen.values()) {
          named++;
          if (!x.slot) {
            skips.push(`${seed}:${x.key}:${x.skip}`);
            continue;
          }
          tagged++;
          for (let t = x.slot.start; t <= x.slot.start + runTime(x.slot.hold); t += 0.05) expect(lay(x.key, x.anchor!, t), `${x.key} t=${t.toFixed(2)}`).not.toBeNull();
        }
      }
      expect(named).toBeGreaterThan(20);
      // Misses are towers blocking the whole pass, or a phone pass sweeping the building across its narrow frame; the e2e counts the browser's.
      expect(tagged / named, skips.join(" ")).toBeGreaterThanOrEqual(W.min);
    }, 60_000);
  }
});
