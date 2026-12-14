import { describe, expect, it } from "vitest";
import { FLIGHT } from "../../src/particles/formations/chicago";
import { flightPoseAhead, flightStop, lookAt, startFlight, type Flight, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";
import { FOV } from "../../src/particles/view";
import { BANNER, candidates, faded, fits, layTag, occluded, projectView, type Bounds, type Tag } from "../../src/particles/tour-banner";
import { NAMES_CAP, TAGS, arrivedAtFirst, clashes, declutter, keeps, lifePhase, mustCut, stacked, shapes, step, tagCap, tagOptions, tierOf, type Item, type Life, type Opt, type Ok } from "../../src/particles/tour-tags";

const M = { post: 46, run: 44, rise: 40, lead: 36 };
const size = { w: 150, h: 34 };
const labelled = FLIGHT.landmarks.filter((l) => l.label);
const B: Bounds = { l: 16, t: 80, r: 1424, b: 836 };

const opts = (over: Partial<Parameters<typeof tagOptions>[0]> = {}) =>
  tagOptions({ anchors: candidates(2, 1), foot: () => ({ x: 600, y: 500 }), seen: () => true, size, m: M, b: B, ...over });
const rect = (t: Tag): Bounds => ({ l: t.bx, t: t.by, r: t.bx + t.w, b: t.by + t.h });
const overlap = (a: Bounds, b: Bounds) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
/** A leader leg crossing a box (legs are axis-aligned). */
const crosses = (leader: Tag, box: Tag) => {
  const p = leader.path, r = rect(box);
  for (let i = 0; i + 3 < p.length; i += 2) if (overlap({ l: Math.min(p[i]!, p[i + 2]!), t: Math.min(p[i + 1]!, p[i + 3]!), r: Math.max(p[i]!, p[i + 2]!), b: Math.max(p[i + 1]!, p[i + 3]!) }, r)) return true;
  return false;
};
const clean = (tags: Tag[]) => {
  for (const a of tags) for (const b of tags) if (a !== b) { if (overlap(rect(a), rect(b)) || crosses(a, b)) return false; }
  return true;
};
const item = (key: string, x: number, y: number, tier = 2, dist = 1, over: Partial<Parameters<typeof tagOptions>[0]> = {}): Item<Opt> => ({ key, tier, dist, options: () => tagOptions({ anchors: candidates(2, 1), foot: () => ({ x, y }), seen: () => true, size, m: M, b: B, ...over }) });

describe("tag cap", () => {
  it("shows about 4 tags on a phone, 6 on a tablet, 8 on a desktop", () => {
    expect([tagCap(375), tagCap(900), tagCap(1440)]).toEqual([4, 6, 8]);
  });
});

describe("anchor options", () => {
  it("offers the roof T first, then the same T lifted higher, before any elbow", () => {
    const o = [...opts()];
    expect(o[0]!.anchor.kind).toBe("t");
    expect(o[0]!.tag.path[3]).toBeGreaterThan(o[1]!.tag.path[3]!);
    expect(o[TAGS.steps]!.anchor.kind).toBe("elbow");
  });

  it("takes an elbow or side leader on a visible body point when the roof is hidden", () => {
    const first = opts({ seen: (at) => at >= 0 }).next().value!;
    expect(first.anchor.kind).toBe("elbow");
    expect(first.anchor.at).toBeGreaterThanOrEqual(0);
    expect([...opts({ seen: (at) => at >= 0 })].every((o) => o.anchor.kind !== "t")).toBe(true);
  });

  it("offers nothing when every point is hidden, unless the tag is already open", () => {
    expect([...opts({ seen: () => false })]).toHaveLength(0);
    expect([...opts({ seen: () => false, hidden: true })].length).toBeGreaterThan(0);
  });

  it("puts hidden points after visible ones", () => {
    const o = [...opts({ seen: (at) => at === 1, hidden: true })];
    const firstHidden = o.findIndex((x) => x.anchor.at !== 1);
    expect(o.slice(0, firstHidden).every((x) => x.anchor.at === 1)).toBe(true);
  });

  it("skips a point that is behind the eye or faded out", () => {
    expect([...opts({ foot: (at) => (at === -1 ? null : { x: 600, y: 500 }) })].some((o) => o.anchor.at === -1)).toBe(false);
  });

  it("keeps the shown tag's anchor and stack first, so a tag never slides", () => {
    const anchor = candidates(2, 1)[5]!;
    const first = opts({ sticky: { anchor, k: 2 } }).next().value!;
    expect(first.anchor).toEqual(anchor);
    expect(first.k).toBe(2);
  });

  it("only offers tags whose foot and box are inside the bounds", () => {
    for (const o of opts({ foot: () => ({ x: 1400, y: 120 }) })) {
      expect(o.tag.bx).toBeGreaterThanOrEqual(B.l);
      expect(o.tag.bx + o.tag.w).toBeLessThanOrEqual(B.r);
      expect(o.tag.by).toBeGreaterThanOrEqual(B.t);
    }
  });
});

describe("declutter", () => {
  it("gives two landmarks whose natural boxes overlap two tags that do not", () => {
    const a = item("a", 600, 500), b = item("b", 640, 500);
    // Both would take the roof T and land on the same box.
    const t0 = a.options()[Symbol.iterator]().next().value!.tag, t1 = b.options()[Symbol.iterator]().next().value!.tag;
    expect(overlap(rect(t0), rect(t1))).toBe(true);
    const out = declutter([a, b], 8, []);
    expect([...out.keys()].sort()).toEqual(["a", "b"]);
    const [x, y] = [out.get("a")!.tag, out.get("b")!.tag];
    expect(overlap(rect(x), rect(y))).toBe(false);
    expect(clean([x, y])).toBe(true);
  });

  it("keeps a crowd of nearby landmarks free of overlaps and of leaders through boxes", () => {
    const items = Array.from({ length: 8 }, (_, i) => item(`k${i}`, 560 + i * 34, 520 + (i % 3) * 14, 2, i));
    const out = declutter(items, 8, []);
    expect(out.size).toBeGreaterThan(2);
    expect(clean([...out.values()].map((o) => o.tag))).toBe(true);
  });

  it("never lets a tag sit on the page's UI", () => {
    const ui: Bounds = { l: 560, t: 330, r: 700, b: 470 };
    const out = declutter([item("a", 600, 500)], 8, [ui]);
    const t = out.get("a")!.tag;
    expect(shapes(t).some((s) => overlap(s, ui))).toBe(false);
  });

  it("drops the farthest when there is no room, and keeps the presented one", () => {
    // A column so narrow that only a couple of tags fit.
    const tight: Bounds = { l: 500, t: 380, r: 760, b: 560 };
    const items = [item("far", 600, 520, 2, 9, { b: tight }), item("near", 610, 520, 2, 2, { b: tight }), item("lead", 620, 520, 0, 20, { b: tight })];
    const out = declutter(items, 8, []);
    expect(out.has("lead")).toBe(true);
    expect(out.has("far") && !out.has("near")).toBe(false);
    expect(clean([...out.values()].map((o) => o.tag))).toBe(true);
  });

  it("serves the presented stop first, then open tags, then the nearer of the rest", () => {
    const out = declutter([item("far", 600, 500, 3, 9), item("near", 600, 500, 3, 1), item("lead", 600, 500, 0, 30)], 1, []);
    expect([...out.keys()]).toEqual(["lead"]);
    expect([...declutter([item("far", 600, 500, 3, 9), item("near", 600, 500, 3, 1)], 1, []).keys()]).toEqual(["near"]);
  });

  it("stops at the cap", () => {
    const items = Array.from({ length: 10 }, (_, i) => item(`k${i}`, 100 + i * 140, 500, 2, i));
    expect(declutter(items, 4, []).size).toBe(4);
  });

  it("keeps a tag that is already shown on the same anchor while it still clears the others", () => {
    const a = item("a", 600, 500);
    const first = declutter([a], 8, []).get("a")!;
    const again = declutter([item("a", 600, 500, 2, 1, { sticky: { anchor: first.anchor, k: first.k } }), item("b", 900, 500)], 8, []);
    expect(again.get("a")!.tag).toEqual(first.tag);
  });

  it("treats a closing tag as in the way", () => {
    const closing = declutter([item("a", 600, 500)], 8, []).get("a")!.tag;
    const out = declutter([item("b", 700, 500)], 8, shapes(closing));
    expect(clashes(out.get("b")!.tag, shapes(closing))).toBe(false);
  });

  it("cuts a tag that lost its place and overlaps a placed one, but lets a clear one close", () => {
    const a = declutter([item("a", 600, 500)], 8, []).get("a")!.tag;
    const near = [{ tag: layTag({ kind: "t", at: -1, dir: 1 }, { x: 640, y: 500 }, size, M) }];
    expect(mustCut(a, near)).toBe(true);
    expect(mustCut(layTag({ kind: "t", at: -1, dir: 1 }, { x: 100, y: 300 }, size, M), near)).toBe(false);
    expect(mustCut(null, near)).toBe(false);
  });

  it("clash covers box, crosshair and leader legs", () => {
    const t = layTag({ kind: "t", at: -1, dir: 1 }, { x: 600, y: 500 }, size, M);
    expect(clashes(t, [{ l: 595, t: 470, r: 605, b: 480 }])).toBe(true);
    expect(clashes(t, [{ l: 0, t: 0, r: 10, b: 10 }])).toBe(false);
    expect(clashes(t, [{ l: 590, t: 495, r: 610, b: 505 }])).toBe(true);
  });
});

describe("intro and pilot names", () => {
  it("shows no tag until the camera reaches the first stop", () => {
    expect(arrivedAtFirst(6.5, 0)).toBe(false);
    expect(arrivedAtFirst(6.5, 6.49)).toBe(false);
    expect(arrivedAtFirst(6.5, 6.5)).toBe(true);
    expect(arrivedAtFirst(undefined, 0)).toBe(true);
  });

  it("the first stop of every real route starts after the camera has had time to fly in", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) expect(startFlight(FLIGHT, [0, FLIGHT.cruise, 0], [0, 0, 0], mulberry(seed)).stops[0]!.t0).toBeGreaterThan(1);
  });

  it("the names cap covers every labelled landmark", () => {
    expect(NAMES_CAP).toBeGreaterThanOrEqual(FLIGHT.landmarks.filter((l) => l.label).length);
  });

  it("gives every landmark in view its tag at once, none overlapping", () => {
    const items = Array.from({ length: 12 }, (_, i) => item(`k${i}`, 120 + (i % 6) * 230, 220 + Math.floor(i / 6) * 360, 2, i));
    const out = declutter(items, NAMES_CAP, []);
    expect(out.size).toBe(12);
    expect(clean([...out.values()].map((o) => o.tag))).toBe(true);
  });

  it("opens a names tag on the first frame: no dwell", () => {
    expect(step(undefined, "yes", 1, false, 0)!.st).toBe("pending");
    expect(step({ st: "pending", at: 1, lost: null }, "yes", 1, false, 0)!.st).toBe("open");
  });
});

describe("pilot names along real flights", () => {
  for (const W of [{ cw: 1440, ch: 900, lens: [0, 0], bounds: { l: 16, t: 80, r: 1424, b: 836 }, m: M }, { cw: 375, ch: 812, lens: [0, 0], bounds: { l: 16, t: 100, r: 359, b: 748 }, m: { post: 34, run: 30, rise: 30, lead: 26 } }]) {
    it(`w${W.cw}: every placed landmark is in view and unobstructed; tags never overlap`, () => {
      const e: V3 = [0, 0, 0], a: V3 = [0, 0, 0], view = new Float32Array(16), px = new Float32Array(2);
      let frames = 0, many = 0, bad = 0;
      for (const seed of [1, 2, 3]) {
        const f: Flight = startFlight(FLIGHT, [0, FLIGHT.cruise, 0], [0, 0, 0], mulberry(seed));
        for (let t = 1; t < 100; t += 0.1) {
          flightPoseAhead(f, t, e, a);
          lookAt(view, e, a, [0, 1, 0]);
          const items: Item<Opt>[] = [];
          for (const lm of labelled) {
            const lb = lm.label!, pts = [lb.top, ...lb.body];
            const foots = pts.map((p) => (projectView(view, W.lens, W.cw, W.ch, FOV, p, px) && px[0]! > 0 && px[0]! < W.cw && px[1]! > 0 && px[1]! < W.ch ? { x: px[0]!, y: px[1]! } : null));
            const vis = pts.map((p) => !occluded(e, p, FLIGHT.screens ?? []));
            items.push({ key: lm.key, tier: 2, dist: Math.hypot(e[0] - lm.at[0], e[1] - lm.at[1], e[2] - lm.at[2]), options: () => tagOptions({ anchors: candidates(lb.body.length, 1), foot: (at) => foots[at + 1]!, seen: (at) => vis[at + 1]!, size: { w: lb.name.length * 8 + 28, h: 32 }, m: W.m, b: W.bounds }) });
          }
          const out = declutter(items, NAMES_CAP, []);
          frames++;
          if (out.size >= 3) many++;
          if (!clean([...out.values()].map((o) => o.tag))) bad++;
          for (const [k, o] of out) expect(fits(o.tag, W.bounds), k).toBe(true);
        }
      }
      expect(many, `${many}/${frames} frames with 3+ names`).toBeGreaterThan(0);
      expect(bad).toBe(0);
    });
  }
});

describe("tag life", () => {
  const run = (frames: Ok[], dt = 0.05, from?: Life) => {
    let l = from, t = 0;
    const log: (string | undefined)[] = [];
    for (const ok of frames) {
      l = step(l, ok, (t += dt));
      log.push(l?.st);
    }
    return { l, log, t };
  };
  const yes = (s: number, dt = 0.05) => Array<Ok>(Math.round(s / dt)).fill("yes");

  it("waits for a place to hold before opening, so a passing glimpse shows nothing", () => {
    expect(run(yes(TAGS.enter - 0.1)).log.includes("open")).toBe(false);
    expect(run(yes(TAGS.enter + 0.1)).log.includes("open")).toBe(true);
  });

  it("holds a waiting tag shut while the route says its place will not last", () => {
    const waiting = [...yes(0.2), ...Array<Ok>(12).fill("wait")];
    expect(run(waiting).log.at(-1)).toBe("pending");
    expect(run([...waiting, ...yes(0.1)]).log.at(-1)).toBe("open");
  });

  it("keeps: the place must hold at every sampled instant of the next second", () => {
    expect(keeps(() => true)).toBe(true);
    expect(keeps((dt) => dt < 0.9)).toBe(false);
  });

  it("forgives a brief gap while waiting, but not a long one", () => {
    const short = run([...yes(0.2), "no", "no", ...yes(0.3)]);
    expect(short.log.includes("open")).toBe(true);
    const long = run([...yes(0.2), ...Array<Ok>(5).fill("no"), ...yes(0.2)]);
    expect(long.log.includes("open")).toBe(false);
  });

  it("stays open for at least a second when only its anchor is hidden", () => {
    let l: Life | undefined = { st: "open", at: 10, lost: null };
    let t = 10;
    const states: string[] = [];
    for (let i = 0; i < 60; i++) {
      t += 0.05;
      l = step(l, "soft", t);
      states.push(l?.st ?? "gone");
    }
    expect(states.indexOf("closing") * 0.05).toBeGreaterThanOrEqual(BANNER.minHold - 0.06);
  });

  it("rides out a short occlusion without closing", () => {
    let l: Life | undefined = { st: "open", at: 0, lost: null };
    for (let t = 2; t < 2.3; t += 0.05) l = step(l, "soft", t);
    expect(l!.st).toBe("open");
    l = step(l, "yes", 2.35);
    expect(l!.lost).toBeNull();
  });

  it("closes after the grace once its anchor stays hidden", () => {
    let l: Life | undefined = { st: "open", at: 0, lost: null };
    for (let t = 2; t < 2 + TAGS.grace + 0.1; t += 0.05) l = step(l, "soft", t);
    expect(l!.st).toBe("closing");
  });

  it("closes at once when its place is gone", () => {
    expect(step({ st: "open", at: 0, lost: null }, "no", 0.2)!.st).toBe("closing");
  });

  it("closes the box, retracts the leader, then is gone", () => {
    let l = step({ st: "open", at: 0, lost: null }, "no", 5)!;
    expect(lifePhase(l, 5)!.box).toBeGreaterThan(0.99);
    expect(lifePhase(l, 5 + BANNER.close + 0.05)!.box).toBe(0);
    expect(lifePhase(l, 5 + BANNER.close + 0.05)!.line).toBeGreaterThan(0);
    expect(step(l, "yes", 5 + 0.1)!.st).toBe("closing");
    l = step(l, "no", 5 + BANNER.close + BANNER.drop + 0.05) as Life;
    expect(l).toBeUndefined();
  });

  it("grows the box from the start of the open and holds without end", () => {
    const l: Life = { st: "open", at: 3, lost: null };
    expect(lifePhase(l, 3.01)!.box).toBe(0);
    expect(lifePhase(l, 3 + 600)!.box).toBe(1);
  });

  it("tiers: the presented stop always first, then young open, old open, then waiting", () => {
    const open: Life = { st: "open", at: 0, lost: null };
    expect([tierOf(open, true, 9), tierOf(open, false, 0.5), tierOf(open, false, 9), tierOf(undefined, true, 9), tierOf({ st: "pending", at: 0, lost: null }, false, 9)]).toEqual([0, 1, 2, 0, 3]);
  });
});

describe("along real tours", () => {
  const widths = [
    { cw: 1440, ch: 900, lens: [0.48, 0], back: 1, bounds: { l: 740, t: 80, r: 1424, b: 836 }, m: M, away: 1 as const },
    { cw: 1024, ch: 768, lens: [0.48, 0], back: 1.5, bounds: { l: 552, t: 76, r: 1008, b: 704 }, m: M, away: 1 as const },
    // Tablet portrait: the stacked copy leaves one strip; the camera aims there and pulls back (director stripLens).
    { cw: 768, ch: 900, lens: [0, -0.77], back: 5, bounds: { l: 16, t: 758, r: 752, b: 836 }, m: M, away: 1 as const },
    { cw: 375, ch: 812, lens: [0, -0.36], back: 1.8, bounds: { l: 16, t: 390, r: 359, b: 748 }, m: { post: 34, run: 30, rise: 30, lead: 26 }, away: 1 as const },
  ];
  
  for (const W of widths) {
    it(`w${W.cw}: several tags at once, never overlapping, within the cap, each open at least a second`, () => {
      const e: V3 = [0, 0, 0], a: V3 = [0, 0, 0], view = new Float32Array(16), px = new Float32Array(2);
      const plan = { l: W.bounds.l + 8, t: W.bounds.t + 8, r: W.bounds.r - 8, b: W.bounds.b - 8 };
      let frames = 0, multi = 0, bad = 0, over = 0, opened = 0;
      const got1 = new Map<string, number>(), seenStops = new Set<string>();
      const short: string[] = [];
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const f: Flight = startFlight(FLIGHT, [0, FLIGHT.cruise, 0], [0, 0, 0], mulberry(seed));
        const lives = new Map<string, { life: Life; tag: Tag | null; anchor: ReturnType<typeof candidates>[number]; k: number }>();
        for (let t = 1; t < 100; t += 0.05) {
          const pull = flightPoseAhead(f, t, e, a);
          for (let c = 0; c < 3; c++) e[c] = a[c]! + (e[c]! - a[c]!) * (1 + (W.back - 1) * pull);
          lookAt(view, e, a, [0, 1, 0]);
          if (flightStop(f, t)?.key === FLIGHT.watch?.key) { lives.clear(); continue; }
          const presented = flightStop(f, t)?.key;
          const items: Item<Opt>[] = [];
          const fixed: Bounds[] = [];
          const seen = new Map<string, boolean[]>();
          for (const lm of labelled) {
            const cur = lives.get(lm.key);
            if (cur?.life.st === "closing") { if (cur.tag) fixed.push(...shapes(cur.tag)); continue; }
            const lb = lm.label!, pts = [lb.top, ...lb.body];
            const foots = pts.map((p) => (projectView(view, W.lens, W.cw, W.ch, FOV, p, px) && !faded(Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), 0.4) && px[0]! > -40 && px[0]! < W.cw + 40 && px[1]! > -40 && px[1]! < W.ch + 40 ? { x: px[0]!, y: px[1]! } : null));
            if (!foots.some(Boolean)) continue;
            const vis = pts.map((p) => !occluded(e, p, FLIGHT.screens ?? []));
            seen.set(lm.key, vis);
            const open = cur?.life.st === "open";
            items.push({
              key: lm.key,
              tier: tierOf(cur?.life, lm.key === presented, t),
              dist: Math.hypot(e[0] - lm.at[0], e[1] - lm.at[1], e[2] - lm.at[2]),
              stale: open ? cur.tag : undefined,
              options: () => tagOptions({ anchors: candidates(lb.body.length, W.away), foot: (at) => foots[at + 1]!, seen: (at) => vis[at + 1]!, size: { w: lb.name.length * 8 + 28, h: 32 }, m: W.m, b: open ? W.bounds : plan, sticky: open ? { anchor: cur.anchor, k: cur.k } : undefined, hidden: open || lm.key === presented, wide: lm.key === presented ? { ...W.bounds, r: Math.min(W.cw - 8, W.bounds.r + 24), b: Math.min(W.ch - 8, W.bounds.b + 24) } : undefined }),
            });
          }
          const placed = declutter(items, tagCap(W.cw), fixed);
          const drawn: Tag[] = [];
          for (const lm of labelled) {
            const cur = lives.get(lm.key), got = placed.get(lm.key);
            const sn = got && seen.get(lm.key)![got.anchor.at + 1];
            const was = cur?.life;
            if (!got && was?.st === "open" && mustCut(cur!.tag, placed.values())) { lives.delete(lm.key); continue; }
            const lead = lm.key === presented;
            const ready = !lead && !!got && was?.st === "pending" && t - was.at >= TAGS.enter;
            const lasts = !ready || keeps((dt) => {
              const e2: V3 = [0, 0, 0], a2: V3 = [0, 0, 0], v2 = new Float32Array(16);
              const pull2 = flightPoseAhead(f, t + dt, e2, a2);
              for (let c = 0; c < 3; c++) e2[c] = a2[c]! + (e2[c]! - a2[c]!) * (1 + (W.back - 1) * pull2);
              lookAt(v2, e2, a2, [0, 1, 0]);
              const lb2 = lm.label!, p = got!.anchor.at < 0 ? lb2.top : lb2.body[got!.anchor.at]!;
              if (!projectView(v2, W.lens, W.cw, W.ch, FOV, p, px) || faded(Math.hypot(e2[0] - p[0], e2[1] - p[1], e2[2] - p[2]), 0.4)) return false;
              return fits(layTag(got!.anchor, { x: px[0]!, y: px[1]! }, { w: lb2.name.length * 8 + 28, h: 32 }, stacked(W.m, got!.k), W.bounds), W.bounds);
            });
            const life = step(was, got ? (was?.st === "open" && !sn && !lead ? "soft" : lasts ? "yes" : "wait") : "no", t, false, lead ? 0.1 : TAGS.enter);
            if (was?.st === "open" && life?.st === "closing" && t - was.at < BANNER.minHold - 1e-6 && cur) short.push(`${seed}:${lm.key}@${t.toFixed(2)}`);
            if (was?.st === "pending" && life?.st === "open") opened++;
            if (!life) { lives.delete(lm.key); continue; }
            const next = cur ?? { life, tag: null, anchor: got?.anchor ?? candidates(1, 1)[0]!, k: 0 };
            if (got) [next.tag, next.anchor, next.k] = [got.tag, got.anchor, got.k];
            next.life = life;
            lives.set(lm.key, next);
            if (life.st !== "pending" && next.tag) drawn.push(next.tag);
          }
          frames++;
          const pk = presented && flightStop(f, t)!.t1 < 99 && labelled.some((l) => l.key === presented) ? `${seed}:${presented}@${flightStop(f, t)!.t0}` : "";
          if (pk && lives.get(presented!)?.life.st === "open") got1.set(pk, (got1.get(pk) ?? 0) + 1);
          if (pk) seenStops.add(pk);
          if (drawn.length >= 2) multi++;
          if (!clean(drawn)) { bad++; if (0) console.log(seed, t.toFixed(2), [...lives.values()].filter((l) => l.life.st !== "pending").map((l) => `${l.life.st} ${[...lives.entries()].find(([, v]) => v === l)![0]} ${JSON.stringify(l.tag && [l.tag.bx | 0, l.tag.by | 0, l.tag.path.map(Math.round)])}`)); }
          if ([...lives.values()].filter((l) => l.life.st === "open").length > tagCap(W.cw)) over++;
        }
      }
      // Owner: every presented stop is tagged, even over the tower that blocks it.
      const thin = [...seenStops].filter((k) => (got1.get(k) ?? 0) < 20);
      expect(thin, `presented stops without a second of tag: ${thin.join(" ")}`).toEqual([]);
      expect(opened).toBeGreaterThan(20);
      expect(multi, `${multi}/${frames} frames with 2+ tags`).toBeGreaterThan(0);
      expect(bad, "frames with overlapping tags").toBe(0);
      expect(over).toBe(0);
      // Room taken by the presented stop (which always wins) is the one reason to close early.
      expect(short.length / opened, short.join(" ")).toBeLessThan(0.2);
    }, 120_000);
  }
});
