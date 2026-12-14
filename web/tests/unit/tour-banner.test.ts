import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PARAMS } from "../../src/particles/debug-registry";
import { FLIGHT, POI_PLAN, formations, planToWorld } from "../../src/particles/formations/chicago";
import { lookAt, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";
import * as tb from "../../src/particles/tour-banner";
import {
  BANNER, attachAt, bannerPhase, candidates, collapsePhase, faded, fits, layTag, occluded, projectView, runTime,
  type Anchor, type Bounds,
} from "../../src/particles/tour-banner";

const { grow, open, hold, close, drop, minHold } = BANNER;
const total = runTime(hold);
const M = { post: 46, run: 44, rise: 40, lead: 36 };
const PM = { post: 34, run: 30, rise: 30, lead: 26 };
const size = { w: 150, h: 34 };
const T: Anchor = { kind: "t", at: -1, dir: 1 };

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
  it("lists the roof T first, then elbows, then side leaders, the side away from the copy first", () => {
    const c = candidates(2, 1);
    expect(c[0]).toEqual(T);
    const kinds = c.map((a) => a.kind);
    expect(kinds.lastIndexOf("elbow")).toBeLessThan(kinds.indexOf("side"));
    expect(c.find((a) => a.kind === "elbow")!.dir).toBe(1);
    expect(candidates(2, -1).find((a) => a.kind === "side")!.dir).toBe(-1);
    expect(c.filter((a) => a.kind !== "t")).toHaveLength(2 * 2 * 2);
  });
});

describe("near plane", () => {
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
  const n = 640 * 640, per = Math.floor(320 * 320 * 0.1);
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
