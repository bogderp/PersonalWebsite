// Downtown Chicago: the river, the lakeshore from the Museum Campus to Navy Pier, Buckingham Fountain
// and the ten tallest towers. Plan is in metres from State and Madison (the address-grid origin).
// Towers: Wikipedia "List of tallest buildings in Chicago", pinnacle table, retrieved 2026-12-10.
// Navy Pier: building and Centennial Wheel outlines from OSM (Overpass, 2026-12-11); wheel height from its OSM tag,
// 200 ft rim and 42 gondolas per Navy Pier; other heights estimated from storeys (see chicago-sources.json).
// Outlines: (c) OpenStreetMap contributors, ODbL 1.0; packed by scripts/build-chicago-data.mjs.
import binUrl from "../data/chicago.bin?url&no-inline";
import type { FlightSpec } from "../flight";
import type { FormationId } from "../ids";
import { mulberry, type Rand } from "../rand";
import type { FormationDef } from "../types";
import { MODE, Writer } from "../writer";

export type Pt = number[];
export interface ChicagoPlan {
  river: [Pt[], Pt[], Pt[]];
  shore: Pt[];
  pier: Pt[];
  fountain: Pt[];
  towers: Pt[][];
  /** Outlines in PIER_BUILDINGS order, and the Centennial Wheel's base outline. */
  pierBuildings: Pt[][];
  wheel: Pt[];
}

export function decodeChicago(buf: ArrayBuffer): ChicagoPlan {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31494843) throw new Error("chicago.bin: bad magic");
  const byKind: Pt[][][] = [];
  let o = 6;
  for (let i = v.getUint16(4, true); i > 0; i--) {
    const kind = v.getUint8(o);
    const n = v.getUint16(o + 1, true);
    o += 3;
    const pts: Pt[] = [];
    for (let k = 0; k < n; k++, o += 4) pts.push([v.getInt16(o, true) / 2, v.getInt16(o + 2, true) / 2]);
    (byKind[kind] ??= []).push(pts);
  }
  const one = (k: number) => byKind[k]![0]!;
  return {
    river: [one(0), one(1), one(2)],
    shore: one(3),
    pier: one(4),
    fountain: one(5),
    towers: byKind[6]!,
    pierBuildings: byKind[7] ?? [],
    wheel: byKind[8]?.[0] ?? [],
  };
}

/** Footprint dilation and height exaggeration so towers read at this size. */
const FOOT = 1.25;
export const WM = 0.0026;
export const VM = WM * 2.2;
export const GROUND_Y = -0.6;
/** Buckingham Fountain is a few dozen metres wide; plan and height are enlarged to be seen from here. */
const FX = 3;

/** West is -z so the default camera on +z sits over the lake; north is +x. */
export function planToWorld(e: number, n: number, h: number): [number, number, number] {
  return [(n - FOUNTAIN.center[1]!) * WM, GROUND_Y + h * VM, (e - FOUNTAIN.center[0]!) * WM];
}

export const FOUNTAIN = {
  center: [731.8, -690.2] as Pt,
  basins: [
    { r: 42.5, y: 0.8 },
    { r: 28, y: 4.2 },
    { r: 14, y: 7.6 },
  ],
  jetM: 45,
  seahorses: [0, 1, 2, 3].map((k) => ({ angle: Math.PI / 4 + (k * Math.PI) / 2, r: 36 })),
};

// Plan metres from OSM outlines: Cloud Gate; Pritzker's stage front faces south onto the Great Lawn.
export const BEAN = { center: [370, 76] as Pt };
export const PRITZKER = { stage: [490, 157] as Pt };
/** Traffic: share of all points, segment length and lane offset in metres. */
const CAR_SHARE = 0.05;
const CAR_SEG = 240;
const LANE_M = 7;
const CAR_MAX_N = 2100;
/** Navy Pier buildings in chicago.bin order: height m; Crystal Gardens is glass, the Aon Grand Ballroom domed. */
const PIER_BUILDINGS: { name: string; h: number; glass?: boolean; dome?: boolean }[] = [
  { name: "Family Pavilion", h: 18 },
  { name: "Peoples Energy Welcome Pavilion", h: 12 },
  { name: "Crystal Gardens", h: 15, glass: true },
  { name: "Self Park West Garage", h: 14 },
  { name: "Chicago Shakespeare Theater", h: 22 },
  { name: "Festival Hall", h: 20 },
  { name: "West Terminal Building", h: 9 },
  { name: "Lakeview Terrace", h: 12 },
  { name: "Aon Grand Ballroom", h: 30, dome: true },
];
/** Centennial Wheel hub in plan metres (centre of its OSM outline); rim radius, hub height, axle half-depth, leg spread in metres. */
export const WHEEL_PLAN = [1684.5, 1080] as const;
const WHEEL = { r: 30.5, hub: 32.5, halfDepth: 2.5, foot: 20 };
const PIER_SHARE = 0.045;
/** Detail variants: share of points moved to the landmark, taken only from beyond this plan distance (m). */
const DETAIL_SHARE = 0.1;
const DETAIL_FAR_M = 900;
/** Fireworks: share of points, shell enlargement, and the launch spots (plan metres). */
const FW_SHARE = 0.035;
const FW_ENLARGE = 2.4;
// Off the pier's south-east corner rather than dead east, so the overview's right edge doesn't crop them.
export const FW_BARGE = [2560, 860] as const;
// Launch spots; the shader re-rolls each burst's type, colours, size and exact spot every cycle.
const FW_BURSTS = [
  { e: 2540, n: 900, h: 230 },
  { e: 2620, n: 1010, h: 290 },
  { e: 2480, n: 760, h: 190 },
  { e: 2660, n: 860, h: 260 },
  { e: 2580, n: 640, h: 220 },
  { e: 2700, n: 720, h: 270 },
];
/** Pavilion enlargement; its parts are modelled in true metres about the stage front. */
const PAV = 1.6;
/** Bandshell ribbons as [angle around the stage opening, length m, twist rad], from Gehry's model. */
const RIBBONS: [number, number, number][] = [
  [-0.15, 20, 1.2], [0.15, 24, -0.9], [0.5, 22, 1.4], [0.85, 26, -1.1], [1.2, 18, 0.8], [1.45, 24, -1.3],
  [1.7, 21, 1.0], [1.95, 25, -0.8], [2.3, 22, 1.3], [2.65, 26, -1.0], [3.0, 20, 0.9], [3.3, 17, -1.2],
];

/** Trellis pylons: 24 around a U (straight sides, round far end), as [metres south of the stage, metres east]. */
const PYLONS: [number, number][] = (() => {
  const W = 50, A0 = 5, A1 = 135;
  const side = A1 - A0, total = 2 * side + Math.PI * W;
  return Array.from({ length: 24 }, (_, i) => {
    const d = ((i + 0.5) / 24) * total;
    if (d < side) return [A0 + d, -W] as [number, number];
    if (d > side + Math.PI * W) return [A1 - (d - side - Math.PI * W), W] as [number, number];
    const th = (d - side) / W;
    return [A1 + Math.sin(th) * W, -Math.cos(th) * W] as [number, number];
  });
})();
/** Two mirrored families of pipes; each pair meets on the centre line (nine crossings, per the aerial). */
const PIPES: [number, number][] = [19, 27].flatMap((sum) =>
  Array.from({ length: 24 }, (_, k) => [k, sum - k] as [number, number]).filter(([k, j]) => k < j && j < 24 && j - k > 2),
);

interface Mast {
  de: number;
  dn: number;
  y0: number;
}
interface Tower {
  key: string;
  name: string;
  /** Cited pinnacle height in metres. */
  pinnacleM: number;
  roofM: number;
  /** Body tiers as [from, to, scaleAtFrom, scaleAtTo], heights as fractions of roofM. */
  tiers: [number, number, number, number][];
  masts?: Mast[];
  xbrace?: boolean;
  lit?: number;
  white?: boolean;
}

export const TOWERS: Tower[] = [
  {
    key: "willis", name: "Willis Tower", pinnacleM: 527, roofM: 442,
    tiers: [[0, 0.46, 1, 1], [0.46, 0.62, 0.78, 0.78], [0.62, 0.82, 0.58, 0.58], [0.82, 1, 0.4, 0.4]],
    masts: [{ de: -9, dn: 0, y0: 442 }, { de: 9, dn: 0, y0: 442 }], lit: 0.4,
  },
  {
    key: "hancock", name: "875 North Michigan Avenue", pinnacleM: 457, roofM: 344,
    tiers: [[0, 1, 1, 0.62]], masts: [{ de: 0, dn: -14, y0: 344 }, { de: 0, dn: 14, y0: 344 }], xbrace: true, lit: 0.3,
  },
  {
    key: "trump", name: "Trump International Hotel and Tower", pinnacleM: 423, roofM: 357,
    tiers: [[0, 0.17, 1, 1], [0.17, 0.31, 0.85, 0.85], [0.31, 0.56, 0.7, 0.7], [0.56, 1, 0.55, 0.55]],
    masts: [{ de: 0, dn: 0, y0: 357 }],
  },
  {
    key: "stregis", name: "St. Regis Chicago", pinnacleM: 365, roofM: 365,
    tiers: [[0, 0.33, 1, 0.84], [0.33, 0.66, 0.84, 1], [0.66, 1, 1, 0.84]], lit: 0.5,
  },
  { key: "aon", name: "Aon Center", pinnacleM: 346, roofM: 346, tiers: [[0, 1, 1, 1]], lit: 0.35 },
  {
    key: "franklin", name: "Franklin Center North Tower", pinnacleM: 307, roofM: 270,
    tiers: [[0, 0.74, 1, 1], [0.74, 0.9, 0.72, 0.72], [0.9, 1, 0.45, 0.45]], masts: [{ de: 0, dn: 0, y0: 270 }],
  },
  {
    key: "twopru", name: "Two Prudential Plaza", pinnacleM: 303, roofM: 270,
    tiers: [[0, 0.86, 1, 1], [0.86, 0.9, 0.9, 0.9], [0.9, 0.94, 0.75, 0.75], [0.94, 1, 0.6, 0.6]],
    masts: [{ de: 0, dn: 0, y0: 270 }], lit: 0.45,
  },
  {
    key: "w311", name: "311 South Wacker Drive", pinnacleM: 293, roofM: 293,
    tiers: [[0, 0.87, 1, 1], [0.87, 1, 0.62, 0.62]], lit: 0.5,
  },
  {
    key: "onepru", name: "One Prudential Plaza", pinnacleM: 278, roofM: 183,
    tiers: [[0, 1, 1, 1]], masts: [{ de: 0, dn: 0, y0: 183 }], white: true,
  },
  { key: "nema", name: "NEMA Chicago", pinnacleM: 273, roofM: 273, tiers: [[0, 0.85, 1, 1], [0.85, 1, 1, 0.8]], lit: 0.55 },
];

const hash = (a: number, b: number, c: number) => {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

function centroid(p: Pt[]): Pt {
  let e = 0;
  let n = 0;
  for (const q of p) {
    e += q[0]!;
    n += q[1]!;
  }
  return [e / p.length, n / p.length];
}

function inside(p: Pt[], e: number, n: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a[1]! > n !== b[1]! > n && e < ((b[0]! - a[0]!) * (n - a[1]!)) / (b[1]! - a[1]!) + a[0]!) c = !c;
  }
  return c;
}

function polyDist(path: Pt[], e: number, n: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i] as [number, number];
    const [bx, by] = path[i + 1] as [number, number];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(e - ax - t * dx, n - ay - t * dy));
  }
  return best;
}

type Prim = { weight: number; sample: () => void };

function pick(cdf: number[], r: Rand): number {
  const v = r() * cdf[cdf.length - 1]!;
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const cumulative = (xs: number[]) => {
  let a = 0;
  return xs.map((x) => (a += x));
};

function build(n: number, ctx: { seed?: number; data?: ArrayBuffer; detail?: number }) {
  if (!ctx.data) throw new Error("chicago: data missing");
  const plan = decodeChicago(ctx.data);
  // Reassigned for the detail pass, so every sampler below writes there with a fresh stream.
  let r = mulberry(ctx.seed ?? 0);
  let w = new Writer(n);
  const prims: Prim[] = [];
  const put = (e: number, nn: number, h: number, hue: number, bright: number, mode = 0, u = 0, ax = 0, ay = 0, az = 0) => {
    const [x, y, z] = planToWorld(e, nn, h);
    w.put(x, y, z, hue, bright, mode, u, ax, ay, az);
  };

  // Lakeshore east edge as a function of north; the lake is every point east of it.
  const shoreE = (nn: number) => {
    const s = plan.shore;
    for (let i = 0; i + 1 < s.length; i++) {
      if (nn <= s[i + 1]![1]!) {
        const t = (nn - s[i]![1]!) / (s[i + 1]![1]! - s[i]![1]! || 1);
        return s[i]![0]! + (s[i + 1]![0]! - s[i]![0]!) * Math.max(0, Math.min(1, t));
      }
    }
    return s[s.length - 1]![0]!;
  };
  const onWater = (e: number, nn: number) => e > shoreE(nn) - 4 || plan.river.some((p) => polyDist(p, e, nn) < 40) || inside(plan.pier, e, nn);

  const tower = (poly: Pt[], t: Pick<Tower, "roofM" | "tiers" | "xbrace" | "lit" | "white">, importance: number, seedKey: number) => {
    const c = centroid(poly);
    const ring = poly.map((p) => [c[0]! + (p[0]! - c[0]!) * FOOT, c[1]! + (p[1]! - c[1]!) * FOOT]);
    const lens = ring.map((p, i) => Math.hypot(ring[(i + 1) % ring.length]![0]! - p[0]!, ring[(i + 1) % ring.length]![1]! - p[1]!));
    const edgeCdf = cumulative(lens);
    const perim = edgeCdf[edgeCdf.length - 1]!;
    const tierW = t.tiers.map(([f0, f1, s0, s1]) => (f1 - f0) * t.roofM * perim * ((s0 + s1) / 2));
    const tierCdf = cumulative(tierW);
    const litFrac = t.lit ?? 0.35;
    prims.push({
      weight: Math.pow(tierCdf[tierCdf.length - 1]!, 0.85) * importance,
      sample: () => {
        const [f0, f1, s0, s1] = t.tiers[pick(tierCdf, r)]!;
        const ei = pick(edgeCdf, r);
        const a = ring[ei]!;
        const b = ring[(ei + 1) % ring.length]!;
        const u = r();
        const roll = r();
        const top = roll < 0.2;
        const fy = top ? f1 : f0 + (f1 - f0) * r();
        const sc = s0 + (s1 - s0) * ((fy - f0) / (f1 - f0 || 1));
        const e = c[0]! + (a[0]! + (b[0]! - a[0]!) * u - c[0]!) * sc;
        const nn = c[1]! + (a[1]! + (b[1]! - a[1]!) * u - c[1]!) * sc;
        const h = fy * t.roofM;
        if (top) return put(e, nn, h, t.white ? 0.02 : 0.82, 0.85);
        if (roll < 0.28) {
          const v = ring[ei]!;
          return put(c[0]! + (v[0]! - c[0]!) * sc, c[1]! + (v[1]! - c[1]!) * sc, h, t.white ? 0.02 : 0.8, 0.75);
        }
        if (t.white) return put(e, nn, h, 0.02, 0.35 + r() * 0.35);
        if (t.xbrace && lens[ei]! > 25) {
          const seg = (fy * 5) % 1;
          if (Math.abs(Math.abs(u * 2 - 1) - Math.abs(seg * 2 - 1)) < 0.06 && r() < 0.7) return put(e, nn, h, 0.75, 0.75);
        }
        const floor = Math.floor(h / 3.9);
        const l = hash(floor, Math.floor((u * lens[ei]!) / 6) + ei * 13, seedKey);
        if (l < 1 - litFrac) {
          if (r() < 0.3) put(e, nn, h, 0.85, 0.08);
          return;
        }
        put(e, nn, (floor + 0.5) * 3.9, l > 0.93 ? 0.0 : 0.05 + r() * 0.06, 0.45 + l * 0.5);
      },
    });
  };

  // ---- cited towers: a beacon at the exact pinnacle first, then the body ----
  const occupied: [number, number, number][] = [];
  const towerPrims: Prim[][] = [];
  TOWERS.forEach((t, i) => {
    const first = prims.length;
    const poly = plan.towers[i]!;
    const c = centroid(poly);
    const span = Math.sqrt(poly.reduce((m, p) => Math.max(m, (p[0]! - c[0]!) ** 2 + (p[1]! - c[1]!) ** 2), 0));
    occupied.push([c[0]!, c[1]!, span * FOOT + 20]);
    put(c[0]! + (t.masts?.[0]?.de ?? 0), c[1]! + (t.masts?.[0]?.dn ?? 0), t.pinnacleM, 0.0, 1);
    if (t.masts) for (const m of t.masts) put(c[0]! + m.de, c[1]! + m.dn, t.pinnacleM, 0.0, 1);
    for (let k = 0; k < 4; k++) {
      const [, f1, s0] = t.tiers.at(-1)!;
      put(c[0]! + (r() - 0.5) * 20 * s0, c[1]! + (r() - 0.5) * 20 * s0, t.roofM * f1, 0.82, 0.85);
    }
    tower(poly, t, i < 3 ? 1.5 : 1.1, i);
    for (const m of t.masts ?? []) {
      prims.push({
        weight: 200 * (t.pinnacleM - m.y0) ** 0.5,
        sample: () => {
          const h = m.y0 + (t.pinnacleM - m.y0) * r();
          put(c[0]! + m.de, c[1]! + m.dn, h, 0.6, 0.7);
        },
      });
    }
    towerPrims[i] = prims.slice(first);
  });

  // ---- filler blocks, seeded, in the built-up zones ----
  const zones = [
    { e: [-780, 260], n: [-720, 650], count: 56, h: [60, 250] },
    { e: [-780, 100], n: [-1500, -740], count: 26, h: [30, 150] },
    { e: [250, 950], n: [430, 690], count: 12, h: [80, 220] },
    { e: [250, 1000], n: [780, 1000], count: 12, h: [60, 200] },
    { e: [-780, 250], n: [790, 1700], count: 44, h: [40, 190] },
    { e: [140, 1100], n: [1050, 1950], count: 38, h: [40, 220] },
  ];
  for (const z of zones) {
    let placed = 0;
    for (let guard = 0; placed < z.count && guard < 4000; guard++) {
      const e = z.e[0]! + r() * (z.e[1]! - z.e[0]!);
      const nn = z.n[0]! + r() * (z.n[1]! - z.n[0]!);
      const wm = 24 + r() * 32;
      const dm = 22 + r() * 30;
      const rad = Math.max(wm, dm) * 0.5 + 12;
      if (onWater(e, nn) || polyDist(plan.river[0], e, nn) < 60 + rad) continue;
      if (occupied.some(([oe, on, orad]) => Math.hypot(e - oe, nn - on) < orad + rad)) continue;
      if (Math.hypot(e - FOUNTAIN.center[0]!, nn - FOUNTAIN.center[1]!) < 160) continue;
      occupied.push([e, nn, rad]);
      const h = z.h[0]! + r() * r() * (z.h[1]! - z.h[0]!);
      const poly = [[e - wm / 2, nn - dm / 2], [e + wm / 2, nn - dm / 2], [e + wm / 2, nn + dm / 2], [e - wm / 2, nn + dm / 2]];
      tower(poly, { roofM: h, tiers: [[0, 1, 1, 1]], lit: 0.25 + r() * 0.3 }, 0.55, placed + 100);
      placed++;
    }
  }

  // ---- river ribbons ----
  plan.river.forEach((path, ri) => {
    const half = ri === 0 ? 30 : 22;
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, ay] = path[i] as [number, number];
      const [bx, by] = path[i + 1] as [number, number];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      prims.push({
        weight: len * 7,
        sample: () => {
          const t = r();
          const across = (r() * 2 - 1) * half;
          const bank = Math.abs(across) > half * 0.88;
          put(ax + (bx - ax) * t + nx * across, ay + (by - ay) * t + ny * across, 0, bank ? 0.9 : 0.97, bank ? 0.55 : 0.35 + r() * 0.3, bank ? MODE.STATIC : MODE.SHIMMER, r());
        },
      });
    }
  });

  // ---- shore, pier, lawn, streets, lake ----
  for (let i = 0; i + 1 < plan.shore.length; i++) {
    const a = plan.shore[i]!;
    const b = plan.shore[i + 1]!;
    prims.push({ weight: Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) * 6, sample: () => { const t = r(); put(a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, 0, 0.97, 0.45); } });
  }
  const pier = plan.pier;
  const pc = centroid(pier);
  for (let i = 0; i < pier.length; i++) {
    const a = pier[i]!;
    const b = pier[(i + 1) % pier.length]!;
    prims.push({ weight: Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) * 14, sample: () => { const t = r(); put(a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, 1.5, 0.05, 0.8); } });
  }
  const pe = pier.map((p) => p[0]!);
  const pn = pier.map((p) => p[1]!);
  prims.push({
    weight: 260,
    sample: () => {
      for (let k = 0; k < 30; k++) {
        const e = Math.min(...pe) + r() * (Math.max(...pe) - Math.min(...pe));
        const nn = Math.min(...pn) + r() * (Math.max(...pn) - Math.min(...pn));
        if (inside(pier, e, nn)) return put(e, nn, 1.5, 0.08, 0.3 + r() * 0.3);
      }
      put(pc[0]!, pc[1]!, 1.5, 0.08, 0.5);
    },
  });
  prims.push({
    weight: 1900,
    sample: () => {
      const e = 230 + r() * 740;
      const nn = -1340 + r() * 1700;
      if (e < shoreE(nn) - 20 && !onWater(e, nn)) put(e, nn, 0, 0.85, 0.05);
    },
  });
  prims.push({
    weight: 4200,
    sample: () => {
      const along = r();
      const line = Math.floor(r() * 24);
      if (r() < 0.5) {
        const nn = -1500 + line * 201;
        const e = -820 + along * 2000;
        if (!onWater(e, nn)) put(e, nn, 0, 0.95, 0.1);
      } else {
        const e = -780 + line * 100;
        const nn = -1500 + along * 3500;
        if (e < 1300 && !onWater(e, nn) && !(e > 220 && nn < 400 && nn > -1400)) put(e, nn, 0, 0.95, 0.1);
      }
    },
  });
  prims.push({
    weight: 10000,
    sample: () => {
      const nn = -1500 + r() * 3600;
      put(shoreE(nn) + 30 + r() * r() * 1500, nn, -0.4, 0.97, 0.12 + r() * 0.2, MODE.SHIMMER, r());
    },
  });

  // ---- Buckingham Fountain: three basins, four sea-horse groups, water as FOUNTAIN particles ----
  const [fe, fn] = FOUNTAIN.center as [number, number];
  const fx = (m: number) => m * FX;
  const total = prims.reduce((s, p) => s + p.weight, 0);
  const cdf = cumulative(prims.map((p) => p.weight / total));
  const fountainN = Math.floor(n * 0.14);
  const sprayAt = (e0: number, n0: number, h0: number, a: number, vr: number, vy: number, hue: number) => {
    const [x, y, z] = planToWorld(e0, n0, h0);
    w.put(x, y, z, hue, 0.55 + r() * 0.4, MODE.FOUNTAIN, r(), Math.sin(a) * vr, vy, Math.cos(a) * vr);
  };
  const jetV = (hM: number) => Math.sqrt(12 * fx(hM) * VM);
  const fountainEnd = Math.min(n, fountainN);
  const base = w.i;
  const rims = FOUNTAIN.basins;
  const fountainPoint = (k: number) => {
    const q = r();
    if (k % 10 < 3) {
      const b = rims[Math.floor(r() * 3)]!;
      const a = r() * Math.PI * 2;
      if (r() < 0.55) put(fe + Math.cos(a) * fx(b.r), fn + Math.sin(a) * fx(b.r), fx(b.y), 0.1, 0.55 + r() * 0.2);
      else {
        const rr = fx(b.r) * Math.sqrt(r());
        put(fe + Math.cos(a) * rr, fn + Math.sin(a) * rr, fx(b.y) - 0.5, 0.97, 0.12 + r() * 0.12);
      }
    } else if (q < 0.32) {
      const v = jetV(FOUNTAIN.jetM * (0.7 + r() * 0.3));
      const a = r() * Math.PI * 2;
      sprayAt(fe, fn, fx(rims[2]!.y), a, r() * 0.35, v, 0.97);
    } else if (q < 0.72) {
      const bi = Math.floor(r() * 2);
      const b = rims[bi]!;
      const next = rims[bi + 1]!;
      const a = r() * Math.PI * 2;
      const hv = fx(5 + r() * 3) * VM;
      const vy = Math.sqrt(12 * hv);
      const reach = (fx(b.r) - fx(next.r)) * 0.8 * WM;
      sprayAt(fe + Math.cos(a) * fx(next.r), fn + Math.sin(a) * fx(next.r), fx(next.y), a, (3 * reach) / vy, vy, 0.95);
    } else {
      const s = FOUNTAIN.seahorses[Math.floor(r() * 4)]!;
      const u = r();
      const cx = fe + Math.cos(s.angle) * fx(s.r);
      const cn = fn + Math.sin(s.angle) * fx(s.r);
      if (r() < 0.6) {
        const sway = Math.sin(u * 5) * fx(2.2);
        const body = 0.5 + 0.5 * Math.sin(u * Math.PI);
        put(cx + Math.cos(s.angle) * sway + (r() - 0.5) * fx(1.6) * body, cn + Math.sin(s.angle) * sway + (r() - 0.5) * fx(1.6) * body, fx(1 + u * 12), 0.1, 0.5 + r() * 0.4);
      } else {
        const hv = fx(4 + r() * 3) * VM;
        const vy = Math.sqrt(12 * hv);
        sprayAt(cx, cn, fx(13), s.angle + Math.PI + (r() - 0.5) * 0.5, (3 * fx(14) * WM) / vy, vy, 0.97);
      }
    }
  };
  while (w.i < base + fountainEnd) fountainPoint(w.i - base);

  // ---- Navy Pier: the OSM buildings and the Centennial Wheel ----
  const pierEnd = w.i + Math.floor(n * PIER_SHARE);
  const halls = plan.pierBuildings.map((poly, i) => {
    const lens = poly.map((p, k) => Math.hypot(poly[(k + 1) % poly.length]![0]! - p[0]!, poly[(k + 1) % poly.length]![1]! - p[1]!));
    const edges = cumulative(lens);
    const h = PIER_BUILDINGS[i]?.h ?? 10;
    return { poly, lens, edges, h, c: centroid(poly), glass: PIER_BUILDINGS[i]?.glass, dome: PIER_BUILDINGS[i]?.dome };
  });
  const hallCdf = cumulative(halls.map((b) => b.edges.at(-1)! * (b.h + 12)));
  const [we, wn] = WHEEL_PLAN;
  // The rim is drawn in height metres; widen north-south by the vertical exaggeration so it stays round.
  const rimAt = (a: number, side: number, rad = WHEEL.r): [number, number, number] => [we + side * WHEEL.halfDepth, wn + Math.cos(a) * rad * (VM / WM), WHEEL.hub + Math.sin(a) * rad];
  const pierPoint = () => {
    const q = r();
    if (q < 0.5) {
      const side = r() < 0.5 ? -1 : 1;
      if (q < 0.17) {
        const [e, nn, h] = rimAt(r() * Math.PI * 2, side);
        put(e, nn, h, 0.05, 0.75 + r() * 0.2);
      } else if (q < 0.27) {
        const a = (Math.floor(r() * 42) * Math.PI * 2) / 42;
        const [e, nn, h] = rimAt(a, side, WHEEL.r * r());
        put(e, nn, h, 0.08, 0.4 + r() * 0.2);
      } else if (q < 0.39) {
        // Gondolas hang just inside the rim, one per spoke, lit.
        const a = (Math.floor(r() * 42) * Math.PI * 2) / 42;
        const [, nn, h] = rimAt(a, 0, WHEEL.r - 2.5);
        put(we + (r() - 0.5) * 3, nn + (r() - 0.5) * 4, h - 1.5 + (r() - 0.5) * 2.5, r() < 0.5 ? 0.02 : 0.9, 0.9);
      } else if (q < 0.42) {
        put(we + (r() - 0.5) * WHEEL.halfDepth * 2, wn + (r() - 0.5) * 4, WHEEL.hub + (r() - 0.5) * 3, 0.1, 1);
      } else {
        // A-frame legs: from the hub down to splayed feet on each side of the rim.
        const foot = r() < 0.5 ? -1 : 1;
        const t = r();
        put(we + side * (WHEEL.halfDepth + 4 * t), wn + foot * WHEEL.foot * t * (VM / WM), WHEEL.hub * (1 - t), 0.85, 0.55);
      }
      return;
    }
    const b = halls[pick(hallCdf, r)]!;
    const k = pick(b.edges, r);
    const a = b.poly[k]!;
    const z = b.poly[(k + 1) % b.poly.length]!;
    const u = r();
    const e = a[0]! + (z[0]! - a[0]!) * u;
    const nn = a[1]! + (z[1]! - a[1]!) * u;
    const roll = r();
    const wallH = b.dome ? b.h * 0.6 : b.h;
    const hue = b.glass ? 0.95 : 0.08;
    if (b.dome && roll < 0.35) {
      // Ballroom dome: meridians and rings over the hall's centre.
      const rad = Math.min(...b.poly.map((p) => Math.hypot(p[0]! - b.c[0]!, p[1]! - b.c[1]!))) * 0.9;
      const ring = r() < 0.5;
      const th = ring ? (Math.floor(r() * 5) + 1) * (Math.PI / 12) : r() * (Math.PI / 2);
      const ph = ring ? r() * Math.PI * 2 : (Math.floor(r() * 16) * Math.PI) / 8;
      put(b.c[0]! + Math.cos(ph) * Math.cos(th) * rad, b.c[1]! + Math.sin(ph) * Math.cos(th) * rad, wallH + Math.sin(th) * (b.h - wallH), 0.05, 0.75);
    } else if (roll < 0.3) put(e, nn, wallH, hue, 0.8);
    else if (roll < 0.4) put(a[0]!, a[1]!, r() * wallH, hue, 0.6);
    else if (roll < 0.85) {
      const floor = Math.floor((r() * wallH) / 4.5);
      const lit = hash(floor, Math.floor((u * b.lens[k]!) / 5) + k * 7, b.h) > (b.glass ? 0.2 : 0.55);
      put(e, nn, (floor + 0.5) * 4.5, hue, lit ? 0.6 + r() * 0.3 : 0.12);
    } else {
      const [e0, n0] = b.c as [number, number];
      for (let t = 0; t < 12; t++) {
        const ee = e0 + (r() - 0.5) * 300;
        const en = n0 + (r() - 0.5) * 120;
        if (inside(b.poly, ee, en)) {
          put(ee, en, wallH, hue, 0.2);
          break;
        }
      }
    }
  };
  while (w.i < pierEnd && !w.full && halls.length) pierPoint();

  // ---- fireworks off a barge past the pier's east end, staggered so a burst is usually up ----
  const fwEnd = w.i + Math.floor(n * FW_SHARE);
  const shows = FW_BURSTS.map((b, k) => ({ ...b, u: (k + 0.3 * r()) / FW_BURSTS.length }));
  while (w.i < fwEnd && !w.full) {
    const b = shows[Math.floor(r() * shows.length)]!;
    const [cx, cy, cz] = planToWorld(b.e, b.n, b.h);
    if (r() < 0.1) {
      const [lx, ly, lz] = planToWorld(b.e, b.n, 0);
      w.put(cx, cy, cz, 0.8 / 5, 0.8, MODE.FIREWORK, b.u, lx - cx, ly - cy, lz - cz);
      continue;
    }
    const th = Math.acos(1 - 2 * r());
    const ph = r() * Math.PI * 2;
    // Speed = reach x drag (the shader's), so the shell opens to about FW radius metres, enlarged.
    const v = 115 * FW_ENLARGE * WM * 2.4 * (0.9 + 0.1 * r());
    const d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    w.put(cx, cy, cz, 0.15 / 5, 1, MODE.FIREWORK, b.u, d[0]! * v, d[1]! * v, d[2]! * v);
  }

  // ---- Millennium Park: Cloud Gate and Pritzker Pavilion, enlarged like the fountain ----
  const parkEnd = w.i + Math.floor(n * 0.06);
  const [be, bn] = BEAN.center as [number, number];
  const [pe0, pn0] = PRITZKER.stage as [number, number];
  const px = (m: number) => m * 2.5;
  const parkPoint = () => {
    const q = r();
    if (q < 0.22) {
      // Bean: an ellipsoid shell on the plaza with the omphalos arch cut from its belly.
      const th = Math.acos(1 - 2 * r());
      const ph = r() * Math.PI * 2;
      const de = Math.sin(th) * Math.cos(ph);
      const dn = Math.sin(th) * Math.sin(ph);
      let h = 5 + Math.cos(th) * 5;
      if (h < 3.6 && Math.abs(de) < 0.55) h = 3.6 + (1 - Math.abs(de) / 0.55) * 1.2;
      const glint = r() < 0.25;
      put(be + px(de * 10), bn + px(dn * 6.5), px(h) / 2.2, 0.02, glint ? 0.95 : 0.45 + r() * 0.3, glint ? MODE.SHIMMER : 0, r());
    } else if (q < 0.6) {
      // Bandshell: twisted steel ribbons radiating from the proscenium, curling back (north) and out.
      const k = Math.floor(r() * RIBBONS.length);
      const [ang, len, twist] = RIBBONS[k]!;
      const s = r();
      // Half the points trace the two ribbon edges, so each sheet reads as a clean curved band.
      const edge = r() < 0.5;
      const across = edge ? (r() < 0.5 ? -8 : 8) + (r() - 0.5) * 0.6 : (r() - 0.5) * 16;
      const dir = ang + 0.7 * s * Math.sign(twist);
      const rad = 10 + s * len;
      const tw = twist * s;
      const tan = across * Math.cos(tw);
      const ce = -4 - 14 * s + 10 * s * s * s + across * Math.sin(tw);
      const cn = Math.cos(dir) * rad - Math.sin(dir) * tan;
      const ch = Math.max(0, 14 + (Math.sin(dir) * rad + Math.cos(dir) * tan) * 0.8);
      put(pe0 + cn * PAV, pn0 - ce * PAV, (ch * PAV) / 2.2, 0.02, edge ? 0.95 : 0.3 + r() * 0.3, edge ? 0 : MODE.SHIMMER, r());
    } else if (q < 0.72) {
      // Seating: arced rows fanning out from the stage front.
      const row = Math.floor(r() * 9);
      const ang = (r() - 0.5) * 2.4;
      const rr = 14 + row * 4.5;
      put(pe0 + Math.sin(ang) * rr * PAV, pn0 - Math.cos(ang) * rr * 0.85 * PAV, 0.5, 0.05, 0.35 + r() * 0.25);
    } else if (q < 0.78) {
      // Pylons: lit columns that carry the pipe ends.
      const [pa, pb] = PYLONS[Math.floor(r() * PYLONS.length)]!;
      const top = r() < 0.3;
      put(pe0 + pb * PAV, pn0 - pa * PAV, ((top ? 9 : r() * 9) * PAV) / 2.2, top ? 0.1 : 0.02, top ? 1 : 0.55 + r() * 0.3);
    } else {
      // Trellis pipes: bowed toward the lawn's far end, arching up between pylon tops.
      const [p0, p1] = PIPES[Math.floor(r() * PIPES.length)]!;
      const [a0, b0] = PYLONS[p0]!;
      const [a1, b1] = PYLONS[p1]!;
      const t = r();
      const ca = (a0 + a1) / 2 + Math.abs(b1 - b0) * 0.35;
      const cb = (b0 + b1) / 2;
      const u = 1 - t;
      const pa = u * u * a0 + 2 * u * t * ca + t * t * a1;
      const pb = u * u * b0 + 2 * u * t * cb + t * t * b1;
      put(pe0 + pb * PAV, pn0 - pa * PAV, ((9 + 7 * Math.sin(Math.PI * t)) * PAV) / 2.2, 0.02, 0.6 + r() * 0.35);
    }
  };
  while (w.i < parkEnd && !w.full) parkPoint();

  // ---- traffic: two lanes per street, cut into short dry segments that cars loop along ----
  const segs: { e: number; n: number; de: number; dn: number }[] = [];
  const street = (e0: number, n0: number, de: number, dn: number, len: number, ok: (e: number, nn: number) => boolean) => {
    let start = -1;
    for (let d = 0; d <= len; d += 10) {
      const dry = d < len && ok(e0 + de * d, n0 + dn * d);
      if (dry && start < 0) start = d;
      if (!dry && start >= 0) {
        for (let a = start; d - a >= 80; a += CAR_SEG) {
          const l = Math.min(CAR_SEG, d - a);
          segs.push({ e: e0 + de * a, n: n0 + dn * a, de: de * l, dn: dn * l });
        }
        start = -1;
      }
    }
  };
  // Bright enough to count as structure, so traffic stops at the framed north edge, unlike the faint grid.
  for (let line = 0; line < 24 && -1500 + line * 201 <= CAR_MAX_N; line++) {
    street(-820, -1500 + line * 201, 1, 0, 2000, (e, nn) => !onWater(e, nn));
    const e = -780 + line * 100;
    if (e < 1300) street(e, -1500, 0, 1, 3500, (ee, nn) => nn <= CAR_MAX_N && !onWater(ee, nn) && !(ee > 220 && nn < 400 && nn > -1400));
  }
  const carEnd = w.i + Math.floor(n * CAR_SHARE);
  while (w.i < carEnd && !w.full && segs.length) {
    const g = segs[Math.floor(r() * segs.length)]!;
    const len = Math.hypot(g.de, g.dn);
    const fwd = r() < 0.5;
    // Keep right: the lane sits to the right of the heading.
    const [ue, un] = [(g.de / len) * (fwd ? 1 : -1), (g.dn / len) * (fwd ? 1 : -1)];
    const e0 = (fwd ? g.e : g.e + g.de) + un * LANE_M;
    const n0 = (fwd ? g.n : g.n + g.dn) - ue * LANE_M;
    const [x0, y0, z0] = planToWorld(e0, n0, 1.5);
    const [x1, , z1] = planToWorld(e0 + ue * len, n0 + un * len, 1.5);
    w.put(x0, y0, z0, fwd ? 0.2 : 0.8, 0.55 + r() * 0.35, MODE.CAR, r(), x1 - x0, 0, z1 - z0);
  }

  // ---- everything else by weight ----
  const rest = w.i;
  while (!w.full) prims[pick(cdf, r)]!.sample();

  // ---- detail variant: far filler points re-sample one landmark; every other index stays put, so the morph only moves those ----
  const lm = ctx.detail ? FLIGHT.landmarks[ctx.detail - 1] : undefined;
  if (lm) {
    const city = w;
    r = mulberry((ctx.seed ?? 0) * 31 + ctx.detail!);
    const far = (DETAIL_FAR_M * WM) ** 2;
    const donors: number[] = [];
    for (let i = rest; i < n; i++) {
      const o = i * 4;
      if ((city.pos[o]! - lm.at[0]) ** 2 + (city.pos[o + 2]! - lm.at[2]) ** 2 > far) donors.push(i);
    }
    for (let i = donors.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [donors[i], donors[j]] = [donors[j]!, donors[i]!];
    }
    w = new Writer(Math.min(donors.length, Math.floor(n * DETAIL_SHARE)));
    const tp = towerPrims[["willis", "hancock", "trump"].indexOf(lm.key)];
    const tw = tp ? cumulative(tp.map((p) => p.weight)) : [];
    for (let guard = 0; !w.full && guard < w.n * 8; guard++) {
      if (lm.key === "fountain") fountainPoint(w.i);
      else if (lm.key === "park") parkPoint();
      else if (lm.key === "wheel") pierPoint();
      else if (tp) tp[pick(tw, r)]!.sample();
    }
    for (let k = 0; k < w.i; k++) {
      city.pos.set(w.pos.subarray(k * 4, k * 4 + 4), donors[k]! * 4);
      city.aux.set(w.aux.subarray(k * 4, k * 4 + 4), donors[k]! * 4);
    }
    w = city;
  }
  return w.finish();
}

const FOCUS = (yaw: number, pitch: number, zoom: number) => ({ yaw, pitch, zoom, pan: [0, 0, 0] as [number, number, number] });

/** Plan centroids and outline radii (m) of the ten cited towers, in TOWERS order; a test checks them against the data. */
export const TOWER_PLAN: [number, number, number][] = [
  [-674.6, -364.4, 77], [398.3, 1867.0, 59], [111.3, 767.2, 57], [870.5, 582.2, 60], [518.3, 362.8, 39],
  [-570.7, -188.4, 48], [425.2, 375.1, 42], [-657.0, -499.4, 63], [392.6, 317.9, 76], [395.5, -1665.6, 50],
];
const LANDMARK_PLAN = { willis: TOWER_PLAN[0]!, hancock: TOWER_PLAN[1]!, trump: TOWER_PLAN[2]! };

// Heights in metres: [plan e, plan n, aim height, eye height, pass offset].
const flyBy = (key: string, e: number, nn: number, aimM: number, eyeM: number, reachM: number) => ({
  key,
  at: planToWorld(e, nn, aimM),
  eyeY: planToWorld(e, nn, eyeM)[1],
  reach: reachM * WM,
});

export const FLIGHT: FlightSpec = {
  landmarks: [
    flyBy("fountain", FOUNTAIN.center[0]!, FOUNTAIN.center[1]!, 30, 230, 500),
    flyBy("park", (BEAN.center[0]! + PRITZKER.stage[0]!) / 2, (BEAN.center[1]! + PRITZKER.stage[1]!) / 2, 20, 260, 540),
    flyBy("wheel", WHEEL_PLAN[0], WHEEL_PLAN[1], WHEEL.hub, 150, 330),
    flyBy("willis", LANDMARK_PLAN.willis[0], LANDMARK_PLAN.willis[1], 330, 400, 600),
    flyBy("hancock", LANDMARK_PLAN.hancock[0], LANDMARK_PLAN.hancock[1], 280, 340, 560),
    flyBy("trump", LANDMARK_PLAN.trump[0], LANDMARK_PLAN.trump[1], 260, 320, 540),
  ],
  cruise: GROUND_Y + 520 * VM,
  floor: GROUND_Y + 25 * VM,
  perRoute: 3,
};

export const chicago: FormationDef = {
  data: binUrl,
  thread: "worker",
  view: { w: 14, h: 8.5, spin: 0, tilt: 0, pitch: 0.12, drag: true, swing: 0.05 },
  // Narrower than the map, so on a phone the city fills the width and the ends run off the sides.
  portrait: { w: 8.5 },
  // Cameras zoom about the fountain, which sits at the origin.
  cameras: {
    // The whole map packs every point into a small area; additive blending saturates without this.
    overview: { ...FOCUS(0, 0, 1), dim: 0.72 },
    // Starts from the overview framing, then tours FLIGHT behind the contact form.
    fly: { ...FOCUS(0, 0, 1), dim: 0.72, fly: true },
    fountain: FOCUS(0.45, 0.45, 4.5),
    skyline: FOCUS(1.15, 0.12, 1.5),
    // High over the lawn's south end looking north at the stage, like the aerial postcard.
    park: { ...FOCUS(1.2, 0.85, 10), pivot: [planToWorld(470, 60, 0)[0], -0.6, planToWorld(470, 60, 0)[2]] },
  },
  flight: FLIGHT,
  build,
};

export const formations: Partial<Record<FormationId, FormationDef>> = { chicago };
