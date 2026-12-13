import { describe, expect, it } from "vitest";
import { FLIGHT, TOWERS, TOWER_PLAN, planToWorld } from "../../src/particles/formations/chicago";
import { lookAt, type Stop } from "../../src/particles/flight";
import { BANNER, bannerAt, bannerPhase, occluded, placeBanner, projectView } from "../../src/particles/tour-banner";

const { grow, open, hold, close, drop, lead } = BANNER;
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

describe("current building", () => {
  const named = (k: string) => k !== "fireworks";
  const stops = [stop("willis", 5), stop("fireworks", 12, 6), stop("hancock", 24)];

  it("starts each named stop's banner just before its pass", () => {
    expect(bannerAt(stops, 5 - lead - 0.01, named)).toBeNull();
    expect(bannerAt(stops, 5 - lead + 0.1, named)).toMatchObject({ key: "willis", hold });
    expect(bannerAt(stops, 5 - lead + 0.1, named)!.age).toBeCloseTo(0.1);
    expect(bannerAt(stops, 24 - lead + 1, named)).toMatchObject({ key: "hancock" });
  });

  it("skips stops without a name and ends after the hold", () => {
    expect(bannerAt(stops, 5 - lead + total + 0.01, named)).toBeNull();
    expect(bannerAt(stops, 13, named)).toBeNull();
  });

  it("shortens the hold so a banner ends before the next one starts", () => {
    const tight = [stop("willis", 5, 1), stop("hancock", 8.5)];
    const b = bannerAt(tight, 5 - lead, named)!;
    expect(b.hold).toBeLessThan(hold);
    expect(5 - lead + grow + open + b.hold + close + drop).toBeLessThanOrEqual(8.5 - lead);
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
