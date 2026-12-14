// Grant and Maggie Daley park cover, Lake Shore Drive, Monroe Harbor boats, the Lakefront Trail and its cyclists, in the
// plan metres of chicago.ts. Layout follows aerial references: street-aligned lawn rooms framed by dense tree blocks.
import type { Rand } from "../rand";
import { MODE, type Writer } from "../writer";
import { ORIGIN, planToWorld } from "./chicago-frame";
import { ROADS, type RoadGroup } from "./chicago-roads";

type Rect = [number, number, number, number];
/** Grant Park's lawn and rider limits in plan n; its west edge is Michigan Avenue (see ROADS). */
export const GRANT = { w: 280, s: -1340, n: 250 };
/** Buckingham Fountain's pink granite plaza, between Columbus and the drive. */
export const PLAZA: Rect = [616, 860, -890, -490];
/** The trail's metres inland from the shore, and its south and north ends (plan n). */
export const TRAIL = { inland: 32, s: -1640, n: 2100 };
/** Shares of all points. */
export const GREEN_SHARE = { lawn: 0.025, trees: 0.05, plaza: 0.008, lines: 0.008, cars: 0.004, trail: 0.01 };

type Seg = [number, number, number, number, number];
const SEGS: Seg[] = [];
const WAYS: { g: RoadGroup; one: boolean; half: number; pts: [number, number][]; arc: number[] }[] = [];
for (const [g, one, half, flat] of ROADS) {
  const pts: [number, number][] = [];
  const arc = [0];
  for (let i = 0; i < flat.length; i += 2) {
    pts.push([flat[i]!, flat[i + 1]!]);
    if (i) arc.push(arc[arc.length - 1]! + Math.hypot(flat[i]! - flat[i - 2]!, flat[i + 1]! - flat[i - 1]!));
  }
  WAYS.push({ g, one: !!one, half, pts, arc });
  for (let i = 1; i < pts.length; i++) SEGS.push([pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1], half]);
}
const CELL = 40;
const GRID = new Map<number, Seg[]>();
for (const sg of SEGS) {
  const [i0, i1] = [Math.floor(Math.min(sg[0], sg[2]) / CELL) - 1, Math.floor(Math.max(sg[0], sg[2]) / CELL) + 1];
  const [j0, j1] = [Math.floor(Math.min(sg[1], sg[3]) / CELL) - 1, Math.floor(Math.max(sg[1], sg[3]) / CELL) + 1];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (GRID.get(i * 4096 + j) ?? GRID.set(i * 4096 + j, []).get(i * 4096 + j)!).push(sg);
}

/** Metres from (e, n) to the nearest road's kerb; negative on the carriageway. */
export function roadClear(e: number, nn: number): number {
  let best = 1e9;
  for (const [ae, an, be, bn, half] of GRID.get(Math.floor(e / CELL) * 4096 + Math.floor(nn / CELL)) ?? []) {
    const [de, dn] = [be - ae, bn - an];
    const t = Math.max(0, Math.min(1, ((e - ae) * de + (nn - an) * dn) / (de * de + dn * dn || 1)));
    best = Math.min(best, Math.hypot(e - ae - de * t, nn - an - dn * t) - half);
  }
  return best;
}

/** East and west extent of a road group across plan n, kerbs included; null where it does not reach. */
export function roadSpan(g: RoadGroup, nn: number): [number, number] | null {
  let [lo, hi] = [1e9, -1e9];
  for (const w of WAYS) {
    if (w.g !== g) continue;
    for (let i = 1; i < w.pts.length; i++) {
      const [a, b] = [w.pts[i - 1]!, w.pts[i]!];
      if ((a[1] - nn) * (b[1] - nn) > 0 || a[1] === b[1]) continue;
      const e = a[0] + ((b[0] - a[0]) * (nn - a[1])) / (b[1] - a[1]);
      lo = Math.min(lo, e - w.half);
      hi = Math.max(hi, e + w.half);
    }
  }
  return lo > hi ? null : [lo, hi];
}

/** A tree strip hugging one side of a road group between two plan n, `gap` off the kerb. */
function strip(g: RoadGroup, side: "w" | "e", n0: number, n1: number, gap: number, depth: number): Rect[] {
  const out: Rect[] = [];
  for (let nn = n0; nn < n1; nn += 40) {
    const sp = roadSpan(g, nn + 20);
    if (!sp) continue;
    out.push(side === "e" ? [sp[1] + gap, sp[1] + gap + depth, nn, nn + 40] : [sp[0] - gap - depth, sp[0] - gap, nn, nn + 40]);
  }
  return out;
}

/** Dense tree blocks and rows between the real roads; each is also clipped off the carriageways at fill time. */
export const BOSQUES: Rect[] = [
  ...strip("michigan", "e", -1595, GRANT.n, 8, 34),
  ...strip("columbus", "w", -975, -145, 8, 34), ...strip("columbus", "e", -975, -430, 8, 28),
  [646, 666, -70, 240],
  ...strip("lsd", "w", -1075, -890, 6, 36), ...strip("lsd", "w", -490, -130, 6, 36),
  [335, 530, -452, -424], [335, 480, -1130, -1106], [392, 530, -690, -668], [335, 478, -1026, -1000],
  [620, 850, -452, -424], [620, 850, -962, -936], [620, 850, -1026, -1002], [625, 850, -1100, -1076],
];
/** Lawn rooms between the roads, lighter and even, each edged by a faint line. */
export const ROOMS: Rect[] = [
  [335, 530, -398, -150], [392, 530, -664, -458], [392, 530, -945, -696], [335, 478, -1395, -1040],
  [622, 730, -395, -150], [746, 850, -395, -150], [625, 850, -1420, -1105],
];
/** Maggie Daley Park's rounded lawns: [centre e, centre n, half e, half n]. */
const ROUNDS: Rect[] = [[750, 50, 80, 45], [820, 160, 50, 75], [700, 190, 45, 35], [790, -10, 60, 30]];

/** A cyclist as [part, metres along the heading, height]: rider, wheels, front and rear lights, sparks (modes/bike.ts reads the part). */
const BIKE_PTS: [number, number, number][] = [[0, -1.2, 2.6], [0, 0, 3], [0, 1.2, 2.6], [1, -2.6, 1], [1, 2.6, 1], [5, 4.4, 1.8], [6, -4.4, 1.8], [2, 0, 1.8], [3, 0, 1.8], [4, 0, 1.8]];

export interface GreenCtx {
  n: number;
  r: Rand;
  w: Writer;
  put: (e: number, nn: number, h: number, hue: number, bright: number, mode?: number, u?: number, ax?: number, ay?: number, az?: number) => void;
  shoreE: (nn: number) => number;
  /** Water, a modelled landmark's footprint or a tower's plot: no park cover there. */
  blocked: (e: number, nn: number) => boolean;
  hash: (a: number, b: number, c: number) => number;
}

/** Trail centreline as plan points from south to north, with cumulative arc length. */
export function trailLine(shoreE: (nn: number) => number): { pts: [number, number][]; arc: number[] } {
  const pts: [number, number][] = [];
  for (let nn = TRAIL.s; nn <= TRAIL.n; nn += 25) pts.push([shoreE(nn) - TRAIL.inland, nn]);
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, arc };
}

function at(line: ReturnType<typeof trailLine>, s: number): [number, number, number, number] {
  const { pts, arc } = line;
  let i = 1;
  while (i < arc.length - 1 && arc[i]! < s) i++;
  const [a, b] = [pts[i - 1]!, pts[i]!];
  const t = Math.max(0, Math.min(1, (s - arc[i - 1]!) / (arc[i]! - arc[i - 1]! || 1)));
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / len, (b[1] - a[1]) / len];
}

const area = (rs: Rect[]) => rs.reduce((a, [e0, e1, n0, n1]) => a + (e1 - e0) * (n1 - n0), 0);

/** Lawns, tree blocks, plaza, drive, boats, the trail's ribbon and its cyclists, each from its own share of the points. */
export function buildGreen(c: GreenCtx): { riders: number } {
  const { n, r, w, put } = c;
  const line = trailLine(c.shoreE);
  const total = line.arc.at(-1)!;
  // Points laid on a jittered grid over each rect, the step set so the share is spent.
  const fill = (rs: Rect[], share: number, lo: number, jit: number, f: (e: number, nn: number, step: number) => void, per = 1, pad = 3) => {
    const budget = Math.max(1, Math.floor(n * share));
    const step = Math.max(lo, Math.sqrt(area(rs) / budget));
    const end = w.i + budget * per;
    for (const [e0, e1, n0, n1] of rs) {
      for (let e = e0 + step / 2; e < e1 && w.i < end; e += step) {
        for (let nn = n0 + step / 2; nn < n1 && w.i < end; nn += step) {
          const [pe, pn] = [e + (r() - 0.5) * step * jit, nn + (r() - 0.5) * step * jit];
          if (!c.blocked(pe, pn) && roadClear(pe, pn) > pad) f(pe, pn, step);
        }
      }
    }
  };

  fill(ROOMS, GREEN_SHARE.lawn, 7, 0.95, (e, nn) => put(e, nn, 0, 0, 0.8 + 0.1 * r(), MODE.TINT, 0, 0.5, 0.95, 0.42));
  // Each room's edge: a faint line, so the rectangles read cleanly.
  for (const [e0, e1, n0, n1] of ROOMS) {
    for (let d = 0; d < e1 - e0; d += 9) for (const nn of [n0, n1]) if (roadClear(e0 + d, nn) > 2) put(e0 + d, nn, 0, 0, 0.6, MODE.TINT, 0, 0.55, 0.9, 0.5);
    for (let d = 0; d < n1 - n0; d += 9) for (const e of [e0, e1]) if (roadClear(e, n0 + d) > 2) put(e, n0 + d, 0, 0, 0.6, MODE.TINT, 0, 0.55, 0.9, 0.5);
  }
  const rounds: Rect[] = ROUNDS.map(([ce, cn, a, b]) => [ce - a, ce + a, cn - b, cn + b]);
  fill(rounds, GREEN_SHARE.lawn * 0.3, 7, 0.95, (e, nn) => {
    if (ROUNDS.some(([ce, cn, a, b]) => ((e - ce) / a) ** 2 + ((nn - cn) / b) ** 2 < 1)) put(e, nn, 0, 0, 0.8 + 0.1 * r(), MODE.TINT, 0, 0.5, 0.95, 0.42);
  });

  // Tree blocks: tight blobs on a grid, deep green, so each block reads as one dark canopy.
  const treePts = Math.max(3, Math.min(14, Math.round((14 * n) / 262144)));
  fill(BOSQUES, GREEN_SHARE.trees / treePts, 11, 0.3, (e, nn, step) => {
    const rr = step * 0.62;
    if (roadClear(e, nn) < rr) return;
    const tone = r();
    for (let k = 0; k < treePts; k++) {
      const [d, a] = [rr * Math.sqrt(r()), r() * Math.PI * 2];
      const dome = Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
      put(e + Math.cos(a) * d, nn + Math.sin(a) * d, 4 + 6 * dome * (0.5 + 0.5 * r()), 0, 0.8 + 0.2 * dome, MODE.TINT, 0, 0.04, 0.52 + 0.14 * tone + 0.1 * dome, 0.14);
    }
  }, treePts, 9);

  // The plaza: pale pink granite, a rounded rectangle clear of the pool.
  const [pe0, pe1, pn0, pn1] = PLAZA;
  fill([PLAZA], GREEN_SHARE.plaza, 6, 0.95, (e, nn) => {
    const [dx, dn] = [Math.max(pe0 + 40 - e, e - (pe1 - 40), 0), Math.max(pn0 + 40 - nn, nn - (pn1 - 40), 0)];
    if (Math.hypot(dx, dn) > 40 || Math.hypot(e - ORIGIN[0], nn - ORIGIN[1]) < 134) return;
    put(e, nn, 0.1, 0, 0.8 + 0.15 * r(), MODE.TINT, 0, 1, 0.68, 0.64);
  });

  // Walks: the formal gardens' diagonals, and Maggie Daley's winding paths.
  const walk = (e: number, nn: number) => put(e, nn, 0.2, 0, 0.7, MODE.TINT, 0, 0.95, 0.86, 0.68);
  for (const [e0, e1, n0, n1] of [[392, 530, -945, -696]] as Rect[]) {
    for (let t = 0; t < 1; t += 7 / Math.hypot(e1 - e0, n1 - n0)) {
      walk(e0 + (e1 - e0) * t, n0 + (n1 - n0) * t);
      walk(e0 + (e1 - e0) * t, n1 - (n1 - n0) * t);
    }
  }
  for (let t = 0; t < 1; t += 0.004) {
    walk(760 + 55 * Math.sin(t * 9), -60 + 310 * t);
    walk(705 + 40 * Math.cos(t * 7 + 1), -60 + 310 * t);
  }

  // Roads from OSM: a kerb line each side, a dashed centre on two-way streets, and cars keeping right.
  // West-of-Michigan stubs yield to buildings; the rest only stop at the water.
  const dry = (e: number, nn: number, g?: RoadGroup) => e < c.shoreE(nn) - 6 && (g !== "cross" || !c.blocked(e, nn));
  const at2 = (wy: (typeof WAYS)[number], d: number): [number, number, number, number] => {
    let i = 1;
    while (i < wy.arc.length - 1 && wy.arc[i]! < d) i++;
    const [a, b] = [wy.pts[i - 1]!, wy.pts[i]!];
    const t = Math.max(0, Math.min(1, (d - wy.arc[i - 1]!) / (wy.arc[i]! - wy.arc[i - 1]! || 1)));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };
  const wayLen = WAYS.map((wy) => wy.arc.at(-1)!);
  const sumLen = wayLen.reduce((a, b) => a + b, 0);
  const lineStep = Math.max(1.6, Math.min(40, (sumLen * 2.4) / Math.max(1, n * GREEN_SHARE.lines)));
  for (const [k, wy] of WAYS.entries()) {
    for (let d = 0; d < wayLen[k]!; d += lineStep * (0.8 + 0.4 * r())) {
      const [pe, pn, ue, un] = at2(wy, d);
      for (const side of wy.one ? [-1, 1] : [-1, 1, 0]) {
        const off = side * wy.half;
        const [e, nn] = [pe - un * off, pn + ue * off];
        if (!dry(e, nn, wy.g) || w.full) continue;
        if (side) put(e, nn, 0, 0, 0.5, MODE.TINT, 0, 0.55, 0.6, 0.72);
        else if (Math.floor(d / 14) % 2) put(e, nn, 0, 0, 0.5, MODE.TINT, 0, 0.85, 0.7, 0.3);
      }
    }
  }
  const cars = Math.floor(n * GREEN_SHARE.cars);
  const cum: number[] = [];
  wayLen.reduce((a, l, k) => (cum[k] = a + l), 0);
  for (let k = 0; k < cars && !w.full; k++) {
    const pick = r() * sumLen;
    const wk = Math.max(0, cum.findIndex((x) => x >= pick));
    const wy = WAYS[wk]!;
    const s0 = r() * wayLen[wk]!;
    const s1 = Math.min(wayLen[wk]!, s0 + 110 + 130 * r());
    const sgn = wy.one || r() < 0.5 ? 1 : -1;
    const [ae, an] = at2(wy, sgn > 0 ? s0 : s1);
    const [be, bn] = at2(wy, sgn > 0 ? s1 : s0);
    const l = Math.hypot(be - ae, bn - an);
    if (l < 82) continue;
    const [ue, un] = [(be - ae) / l, (bn - an) / l];
    const off = wy.half * (wy.one ? (r() - 0.5) * 0.9 : 0.5);
    const [e0, n0] = [ae + un * off, an - ue * off];
    if (!dry(e0, n0, wy.g) || !dry(e0 + ue * l, n0 + un * l, wy.g)) continue;
    const [x0, y0, z0] = planToWorld(e0, n0, 1.5);
    const [x1, , z1] = planToWorld(e0 + ue * l, n0 + un * l, 1.5);
    w.put(x0, y0, z0, un >= 0 ? 0.2 : 0.8, 0.55 + r() * 0.35, MODE.CAR, r(), x1 - x0, 0, z1 - z0);
  }

  // Monroe Harbor: sailboats, a hull and two sail dots, spaced apart on the water east of the trail.
  const boats: [number, number][] = [];
  const want = Math.max(20, Math.min(90, Math.round(n * 0.00025)));
  for (let guard = 0; boats.length < want && guard < want * 40; guard++) {
    const nn = -1100 + r() * 950;
    const e = c.shoreE(nn) + 90 + r() * 420;
    if (boats.every(([be, bn]) => Math.hypot(be - e, bn - nn) > 38)) boats.push([e, nn]);
  }
  for (const [e, nn] of boats) {
    put(e, nn, 0.8, 0, 0.8, MODE.TINT, 0, 0.9, 0.95, 1);
    put(e, nn, 3, 0, 1, MODE.TINT, 0, 1, 1, 1);
    put(e, nn, 5.2, 0, 0.9, MODE.TINT, 0, 1, 1, 1);
  }

  // The trail: a ribbon of warm dots, stratified along its length.
  const trailEnd = w.i + Math.floor(n * GREEN_SHARE.trail);
  const dots = trailEnd - w.i;
  for (let k = 0; k < dots && !w.full; k++) {
    const [e, nn, de, dn] = at(line, ((k + r()) / dots) * total);
    const off = (r() * 2 - 1) * 3;
    put(e + dn * off, nn - de * off, 0.3, 0, 0.5 + 0.15 * r(), MODE.TINT, 0, 0.95, 0.75, 0.4);
  }

  // Cyclists: one chord of the trail each, riding on the right; busiest through the park.
  const riders = Math.max(16, Math.min(360, Math.round(n * 0.0016)));
  for (let k = 0; k < riders && w.i + BIKE_PTS.length <= w.n; k++) {
    let s0 = 0;
    const len = 180 + 90 * r();
    for (let guard = 0; guard < 40; guard++) {
      s0 = r() * (total - len);
      const nn = at(line, s0)[1];
      if (r() < (nn > GRANT.s - 300 && nn < GRANT.n + 100 ? 1 : 0.4)) break;
    }
    const fwd = r() < 0.5;
    const [pe, pn] = at(line, s0 + (fwd ? 0 : len));
    const [qe, qn] = at(line, s0 + (fwd ? len : 0));
    const hl = Math.hypot(qe - pe, qn - pn) || 1;
    const [ue, un] = [(qe - pe) / hl, (qn - pn) / hl];
    const lane = 3.2 + r();
    const [e0, n0] = [pe + un * lane, pn - ue * lane];
    const [x0, , z0] = planToWorld(e0, n0, 0);
    const [x1, , z1] = planToWorld(e0 + ue * hl, n0 + un * hl, 0);
    const key = r();
    for (const [part, along, h] of BIKE_PTS) {
      const [px, py, pz] = planToWorld(e0 + ue * along, n0 + un * along, h);
      w.put(px, py, pz, 0, 1, MODE.BIKE, key, x1 - x0, part * 1e-4, z1 - z0);
    }
  }
  return { riders };
}
