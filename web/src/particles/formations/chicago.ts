// Downtown Chicago, West Loop to the lake and South Loop to Streeterville: river, lakeshore, Buckingham Fountain, Navy Pier,
// the Museum Campus, the ten tallest towers and the river and Michigan Avenue landmarks. Plan is in metres from State and
// Madison (the address-grid origin).
// Towers: Wikipedia "List of tallest buildings in Chicago", pinnacle table, retrieved 2026-12-10.
// Navy Pier and Museum Campus outlines from OSM (Overpass, 2026-12-10/11); wheel height from its OSM tag, 200 ft rim and
// 42 gondolas per Navy Pier; other heights estimated from storeys (see chicago-sources.json).
// Outlines: (c) OpenStreetMap contributors, ODbL 1.0; packed by scripts/build-chicago-data.mjs.
import { SKY_COPIES } from "../sky-protocol";
import binUrl from "../data/chicago.bin?url&no-inline";
import type { FlightSpec, Pass } from "../flight";
import type { FormationId } from "../ids";
import { smooth } from "../math";
import { cumulative, gauss, mulberry, pick } from "../rand";
import { fountainU } from "../modes/fountain";
import type { FormationDef } from "../types";
import { heliPose, type HeliLoop } from "../heli-path";
import { HELI_SCALE, TAIL, TAIL_U } from "../heli-tail";
import { MODE, Writer } from "../writer";
import { FW_SLOTS, FW_TRAIL } from "../fireworks";
import { GROUND_Y, ORIGIN, planToWorld, type Pt, VM, WM } from "./chicago-frame";
import { buildGreen } from "./chicago-green";
import { arcs, headAt, L_RUN, L_SERVICES, L_STATIONS, L_TRACKS, pathAt, timetable } from "./chicago-l";

export { GROUND_Y, planToWorld, VM, WM };

export type { Pt };
export interface ChicagoPlan {
  river: [Pt[], Pt[], Pt[]];
  shore: Pt[];
  pier: Pt[];
  fountain: Pt[];
  towers: Pt[][];
  /** Outlines in PIER_BUILDINGS order, and the Centennial Wheel's base outline. */
  pierBuildings: Pt[][];
  wheel: Pt[];
  field: Pt[];
  shedd: Pt[];
  adler: Pt[];
  /** Convex hull of the stadium's OSM parts. */
  soldierField: Pt[];
  harbor: Pt[][];
  /** Marina City west and east; Wrigley south and north buildings; Wolf Point East and West. */
  marina: Pt[][];
  wrigley: Pt[][];
  tribune: Pt[];
  mart: Pt[];
  wolfPoint: Pt[][];
  art: Pt[];
  /** Soldier Field's colonnades (west 30 m, west 20 m, east 30 m, east 20 m) and the bowl's west and east stands. */
  sfColonnades: Pt[][];
  sfBowl: Pt[][];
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
    field: byKind[9]?.[0] ?? [],
    shedd: byKind[9]?.[1] ?? [],
    adler: byKind[9]?.[2] ?? [],
    soldierField: byKind[10]?.[0] ?? [],
    harbor: byKind[11] ?? [],
    marina: byKind[12] ?? [],
    wrigley: byKind[13] ?? [],
    tribune: byKind[14]?.[0] ?? [],
    mart: byKind[15]?.[0] ?? [],
    wolfPoint: byKind[16] ?? [],
    art: byKind[19]?.[0] ?? [],
    sfColonnades: byKind[20] ?? [],
    sfBowl: byKind[21] ?? [],
  };
}

/** Footprint dilation and height exaggeration so towers read at this size. */
const FOOT = 1.25;
/** Buckingham Fountain is a few dozen metres wide; plan and height are enlarged to be seen from here. */
const FX = 3;

/** Real metres before FX, heights above the pool's water. Tiers 103, 60 and 24 ft across; the pool 280 ft; jet 150 ft. */
export const FOUNTAIN = {
  center: [...ORIGIN] as Pt,
  X: FX,
  pool: { r: 42.7, bay: { half: 8, depth: 4, chamfer: 2 }, lawn: 5, plaza: 66 },
  basins: [
    { r: 15.7, y: 2.4 },
    { r: 9.1, y: 4.9 },
    { r: 3.7, y: 7.6 },
  ],
  jetM: 46,
  // Sea-horse pairs on the diagonals, facing out; small spray figures on the axes, in front of the pool's bays.
  seahorses: [0, 1, 2, 3].map((k) => ({ angle: Math.PI / 4 + (k * Math.PI) / 2, r: 29 })),
  axisJets: { r: 22 },
};

// Plan metres from OSM outlines: Cloud Gate; Pritzker's stage front faces south onto the Great Lawn.
export const BEAN = { center: [370, 76] as Pt };
export const PRITZKER = { stage: [490, 157] as Pt };
/** McCormick Tribune Ice Rink, west of Cloud Gate on Michigan: centre, true half size (e, n) and ice depth in metres. */
export const RINK = { center: [312, 64] as Pt, half: [12, 25] as Pt, X: 1.6, iceM: -2, corner: 6 };
const RINK_Q = 0.2;
const SKATERS = 36;
const CROSSERS = 8;
/** Traffic: share of all points, segment length and lane offset in metres. */
const CAR_SHARE = 0.05;
const CAR_SEG = 240;
const LANE_M = 7;
const CAR_MAX_N = 2100;
/** The elevated L: shares of all points for the structure and the trains; girder half width, platform half length (m). */
const L_SHARE = { structure: 0.035, trains: 0.012 };
const L_GIRDER = 3.5;
const L_PLATFORM = 60;
/** Painted steel, a cool grey-green so the structure reads apart from the warm and blue city. */
const L_STEEL: [number, number, number] = [0.5, 0.85, 0.74];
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
/** The ship's anchor at the pier's east end; H is the seen height. Scenery, kept dim and small (owner). */
// North is the midpoint of the pier's east-end span (OSM 1053–1144).
const ANCHOR = { c: [2405, 1098.5] as Pt, H: 6 };
const WHEEL = { r: 30.5, hub: 32.5, halfDepth: 2.5, foot: 20 };
const PIER_SHARE = 0.045;
/** Museum anchors (plan m): the Field's main block between its porticos; Shedd rotunda and Adler dome from OSM
 *  building:part ways 766511382 and 686342956. Plans are enlarged about them like the fountain's. */
export const MUSEUM_PLAN = { field: [892, -1756], shedd: [1138, -1602], adler: [1741, -1741] } as const;
const MUSEUM_X = { field: 1.15, shedd: 1.2, adler: 1.4 };
const MUSEUM_SHARE = 0.05;
/** River and Michigan Avenue landmarks and Soldier Field: share of all points each, taken from filler, since the
 *  detail variants add the density up close. Anchors in plan metres; Wolf Point is the river fork west of the Mart. */
const POI_SHARE = { marina: 0.012, wrigley: 0.008, tribune: 0.006, lakepoint: 0.007, mart: 0.009, art: 0.008, soldier: 0.013 };
type PoiKey = keyof typeof POI_SHARE;
export const POI_PLAN: Record<PoiKey, Pt> = {
  marina: [-85, 678], wrigley: [300, 888], tribune: [342, 933], lakepoint: [1360, 1175], mart: [-690, 655], art: [312, -271], soldier: [915, -2175],
};
export const RIVER_FORK = [-825.5, 489.5] as const;
/** Heights (m): Wikipedia for the named towers, OSM tags for Wolf Point and Soldier Field (see the sources). */
const MARINA = { top: 179, parkTop: 58, aptBase: 62, floors: 40, petals: 16, X: 1.4 };
const WRIGLEY = { roof: 80, clock: [248, 829] as Pt, side: 15, top: 134, X: 1.2 };
const TRIBUNE = { c: [342, 933] as Pt, half: 16, shaft: 102, top: 141, annex: 24, X: 1.25 };
/** Lake Point Tower (197 m, 70 floors): a trefoil, radius r0 + r1 at the lobe tips; no outline in the data, so placed by its address. */
const LAKE = { c: [1360, 1175] as Pt, top: 197, podium: 9, pod: 58, r0: 13, r1: 25, floors: 70, lobe: Math.PI / 2, X: 1.3 };
const MART = { roof: 75, tower: [-637, 692] as Pt, half: [24, 15], top: 105 };
const WOLF_H = [207, 150];
/** Art Institute: the Michigan Avenue block's roof and attic, its entrance, and the lions on the steps, enlarged LX about their spots. */
const ART = {
  face: 315,
  door: [311, -271] as Pt,
  lions: [[296, -253], [296, -289]] as Pt[],
  LX: 4.5,
  plinth: 5,
  steps: 7,
  // Seen metres: half width, centre pavilion half width and projection, arch width/gap/spring, column centres, bays.
  front: { half: 49, centre: 15, project: 3, cornice: 30, attic: 6, pediment: 6, archW: 6, archGap: 9, spring: 10, cols: [-14.4, -12.9, -4.5, 4.5, 12.9, 14.4], bay: 7 },
};
/** Soldier Field in seen metres about the colonnades' centre: u across (east), v along the axis, which leans `lean` rad
 *  west of north (both fitted to the OSM colonnade ways). The 2003 bowl sits south of centre and overhangs the old walls. */
const SOLDIER = {
  c: [917, -2123] as Pt,
  lean: 0.09,
  col: { u: 99, depth: 6, half: 121, wall: 14, cap: 27, top: 31, bay: 6.2, end: 10 },
  bowl: { v: -63, field: [33, 70], rim: [90, 124], over: { e: 15, w: 9 }, h: { e: 68, w: 60, s: 50, n: 28 } },
};
/** Street centrelines (plan m): Lake to Roosevelt and Halsted to Michigan, medians of OSM way geometry (Overpass,
 *  2026-12-14); Halsted from its address, 800 W. Beyond the Loop the old 1/8-mile pitch carries on. */
export const LOOP_EW = [889, 799, 417, 275, 138, -6, -148, -289, -430, -572, -705, -838, -987, -1092, -1272, -1416, -1629];
export const LOOP_NS = [-1609, -1230, -1107, -986, -749, -624, -499, -378, -252, -129, 3, 137, 285, 453, 590];
const GRID_S = -2907;
const GRID_EW = [
  ...Array.from({ length: 6 }, (_, k) => -1629 - (6 - k) * 201),
  ...[...LOOP_EW].reverse(),
  ...Array.from({ length: 12 }, (_, k) => 889 + (k + 1) * 201),
];
const MAP_S = -2950;
/** West Loop strip west of the river (Lake St to Van Buren, out to Halsted). */
const WEST_LOOP = { e: -1700, n: [-760, 420] as [number, number] };
/** Detail variants: share of points moved to the landmark, taken only from beyond this plan distance (m). */
const DETAIL_SHARE = 0.1;
const DETAIL_FAR_M = 900;
// Most donors stay put, split across the route's landmarks: a 3-stop variant once emptied whole districts (owner).
const DETAIL_DONOR_CAP = 0.35;
/** Point count the detail share is measured against (the 320² budget), so full-detail builds add the same per landmark. */
const DETAIL_REF_N = 320 * 320;
/** Fireworks: share of points, and the reference star reach R (plan metres, enlarged to read from the tour). */
const FW_SHARE = 0.045;
const FW_R_M = 175 * 2.4;
/** Burst height the watch aims at, in R (fireworks.ts heights run about 1.3 to 2.5). */
const FW_AIM_R = 1.9;
// Off the pier's south-east corner rather than dead east, so the overview's right edge doesn't crop them.
export const FW_BARGE = [2560, 860] as const;
// Barges; the show's launch slots spread across them.
export const FW_BURSTS = [
  { e: 2540, n: 900, h: 230 },
  { e: 2620, n: 1010, h: 290 },
  { e: 2480, n: 760, h: 190 },
  { e: 2660, n: 860, h: 260 },
  { e: 2580, n: 640, h: 220 },
  { e: 2700, n: 720, h: 270 },
];
/** Mid-rise tower height (m): the helicopter flies well above the park and low-rise, like the towers' shoulders. */
export const HELI_ALT_M = 170;
/** Its lap runs around Millennium Park to Buckingham Fountain, with a margin past the outermost landmarks. */
export const HELI_LOOP: HeliLoop = {
  e: (BEAN.center[0]! + FOUNTAIN.center[0]!) / 2,
  n: (PRITZKER.stage[1]! + FOUNTAIN.center[1]!) / 2,
  a: Math.abs(PRITZKER.stage[1]! - FOUNTAIN.center[1]!) / 2 + 130,
  b: Math.abs(BEAN.center[0]! - FOUNTAIN.center[0]!) / 2 + 110,
  h: HELI_ALT_M,
  lap: 60,
};
/** Model enlargement; the points are baked nose north at the lap's start, and the shader moves them. */
export const HELI = { scale: HELI_SCALE };
// A fixed count, not a share: the craft is small, so every device can afford it at full detail.
const HELI_N = 2400;
/** Boats: share of points; spectator boats keep clear of the launch barges (plan metres). */
const BOAT_SHARE = 0.008;
const BOAT_COUNT = 16;
const BOAT_CLEAR_M = 260;
/** Pavilion enlargement; its parts are modelled in true metres about the stage front. */
const PAV = 1.6;
/** Pavilion stage in true metres (x east, z north into the shell, y up): proscenium half width and height, stage depth,
 *  floor height and how far the stage lip sits south of the opening. */
const PROSC = { half: 15, top: 19, depth: 18, floor: 1.4, lip: 4 };
/** Headdress panels: [root x, root y, outward angle deg (0 east, 90 up), length, width, curl back rad, root z].
 *  Broad stainless sheets peeling up and back off the proscenium, after photos; a little lopsided, like Gehry's. */
const PANELS: [number, number, number, number, number, number, number][] = [
  [-8, 19, 104, 18, 10, 1.2, 0], [2, 19, 84, 16, 11, 1.0, 0], [11, 19, 64, 19, 10, 1.3, 0],
  [-15, 15, 148, 17, 9, 1.1, 0], [15, 14, 30, 16, 9, 1.2, 0],
  [-15, 6, 178, 13, 8, 1.0, 0], [15, 6, 4, 12, 8, 0.9, 0],
  [-4, 21, 96, 23, 12, 1.45, 4], [8, 21, 74, 21, 11, 1.4, 4], [-13, 19, 126, 21, 10, 1.35, 4], [15, 19, 48, 19, 10, 1.4, 4],
  [-15, 11, 160, 15, 8, 1.3, 3], [15, 10, 18, 16, 8, 1.25, 3],
];
/** Trellis pylons: 24 around a U (straight sides, round far end), as [metres south of the stage, metres east]. */
const TRELLIS = { W: 50, A0: 5, A1: 135, pylon: 11, rise: 0.07 };
const PYLONS: [number, number][] = (() => {
  const { W, A0, A1 } = TRELLIS;
  const side = A1 - A0, total = 2 * side + Math.PI * W;
  return Array.from({ length: 24 }, (_, i) => {
    const d = ((i + 0.5) / 24) * total;
    if (d < side) return [A0 + d, -W] as [number, number];
    if (d > side + Math.PI * W) return [A1 - (d - side - Math.PI * W), W] as [number, number];
    const th = (d - side) / W;
    return [A1 + Math.sin(th) * W, -Math.cos(th) * W] as [number, number];
  });
})();
/** Two mirrored families of straight pipes between pylons, crossing in a diamond lattice (nine on the centre line, per the aerial). */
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

function build(n: number, ctx: { seed?: number; data?: ArrayBuffer; detail?: number[]; full?: boolean }) {
  if (!ctx.data) throw new Error("chicago: data missing");
  // Full: every landmark gets a detail variant's worth of points on top of a city sampled from what is left.
  const nAll = n;
  const fullPer = Math.floor(DETAIL_REF_N * DETAIL_SHARE);
  if (ctx.full) n = Math.max(DETAIL_REF_N, n - FLIGHT.landmarks.length * fullPer);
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
  const inHarbor = (e: number, nn: number) => plan.harbor.some((b) => inside(b, e, nn));
  const onWater = (e: number, nn: number) =>
    e > shoreE(nn) - 4 || plan.river.some((p) => polyDist(p, e, nn) < 40) || inside(plan.pier, e, nn) || inHarbor(e, nn);
  // Grant Park, then the Museum Campus and Burnham Park east of Lake Shore Drive: no grid there.
  const parkland = (e: number, nn: number) => (e >= 220 && nn < 400 && nn > -1640) || (e > 740 && nn <= -1640);
  const westOk = (e: number, nn: number) => e > -850 || (e > WEST_LOOP.e && nn > WEST_LOOP.n[0] && nn < WEST_LOOP.n[1]);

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

  // ---- landmark footprints, as drawn (enlarged where small): no filler on them and no street through them ----
  const grow = (p: Pt[], c: Pt, X: number): Pt[] => p.map((q) => [c[0]! + (q[0]! - c[0]!) * X, c[1]! + (q[1]! - c[1]!) * X]);
  const boxMid = (p: Pt[]): Pt => [
    (Math.min(...p.map((q) => q[0]!)) + Math.max(...p.map((q) => q[0]!))) / 2,
    (Math.min(...p.map((q) => q[1]!)) + Math.max(...p.map((q) => q[1]!))) / 2,
  ];
  const wrigleyC = boxMid(plan.wrigley.flat());
  const poiFoot = [
    ...plan.marina.map((p) => grow(p, boxMid(p), MARINA.X)),
    ...plan.wrigley.map((p) => grow(p, wrigleyC, WRIGLEY.X)),
    grow(plan.tribune, TRIBUNE.c, TRIBUNE.X),
    plan.mart,
    ...plan.wolfPoint,
    plan.art,
    Array.from({ length: 16 }, (_, k): Pt => [LAKE.c[0]! + Math.cos((k * Math.PI) / 8) * LAKE.pod, LAKE.c[1]! + Math.sin((k * Math.PI) / 8) * LAKE.pod]),
  ].filter((p) => p.length > 2);
  const poiBox = poiFoot.map((p) => [Math.min(...p.map((q) => q[0]!)), Math.max(...p.map((q) => q[0]!)), Math.min(...p.map((q) => q[1]!)), Math.max(...p.map((q) => q[1]!))]);
  const inPoi = (e: number, nn: number) => poiBox.some(([e0, e1, n0, n1]) => e > e0! - 10 && e < e1! + 10 && nn > n0! - 10 && nn < n1! + 10);
  for (const p of poiFoot) {
    const c = boxMid(p);
    occupied.push([c[0]!, c[1]!, Math.max(...p.map((q) => Math.hypot(q[0]! - c[0]!, q[1]! - c[1]!))) + 12]);
  }

  // ---- filler blocks, seeded, in the built-up zones ----
  const zones = [
    { e: [-780, 260], n: [-720, 650], count: 56, h: [60, 250] },
    { e: [-780, 100], n: [-1500, -740], count: 26, h: [30, 150] },
    { e: [250, 950], n: [430, 690], count: 12, h: [80, 220] },
    { e: [250, 1000], n: [780, 1000], count: 12, h: [60, 200] },
    { e: [-780, 250], n: [790, 1700], count: 44, h: [40, 190] },
    { e: [140, 1100], n: [1050, 1950], count: 38, h: [40, 220] },
    // South Loop: Printer's Row to the Prairie District, and the Museum Park towers by Central Station.
    { e: [-540, 220], n: [MAP_S + 150, -1500], count: 52, h: [25, 190] },
    { e: [230, 720], n: [MAP_S + 150, -1660], count: 20, h: [30, 220] },
    { e: [WEST_LOOP.e, -880], n: WEST_LOOP.n, count: 30, h: [20, 110] },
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
  for (const basin of plan.harbor) {
    for (let i = 0; i + 1 < basin.length; i++) {
      const a = basin[i]!;
      const b = basin[i + 1]!;
      prims.push({ weight: Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) * 4, sample: () => { const t = r(); put(a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, 0, 0.97, 0.4); } });
    }
  }
  const hb = plan.harbor.flat();
  const [he0, he1, hn0, hn1] = [Math.min(...hb.map((p) => p[0]!)), Math.max(...hb.map((p) => p[0]!)), Math.min(...hb.map((p) => p[1]!)), Math.max(...hb.map((p) => p[1]!))];
  prims.push({
    weight: hb.length ? 700 : 0,
    sample: () => {
      for (let k = 0; k < 20; k++) {
        const e = he0 + r() * (he1 - he0);
        const nn = hn0 + r() * (hn1 - hn0);
        if (inHarbor(e, nn)) return put(e, nn, -0.4, 0.97, 0.12 + r() * 0.2, MODE.SHIMMER, r());
      }
    },
  });
  // Faint ground over the Museum Campus, Burnham Park and Northerly Island, so the harbour reads by contrast.
  const sfPoly = plan.soldierField;
  const campusFoot = [plan.field, plan.shedd, plan.adler, sfPoly];
  prims.push({
    weight: 1100,
    sample: () => {
      const e = 740 + r() * 1110;
      const nn = MAP_S + r() * (-1500 - MAP_S);
      if (e < shoreE(nn) - 20 && !onWater(e, nn) && !(nn > -1640 && e < 1060) && !campusFoot.some((p) => inside(p, e, nn))) put(e, nn, 0, 0.85, 0.05);
    },
  });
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
      if (e < shoreE(nn) - 20 && !onWater(e, nn) && !inPoi(e, nn)) put(e, nn, 0, 0.85, 0.05);
    },
  });
  prims.push({
    weight: 4200,
    sample: () => {
      const along = r();
      if (r() < 0.5) {
        const nn = GRID_EW[Math.floor(r() * GRID_EW.length)]!;
        const e = WEST_LOOP.e - 20 + along * 2900;
        if (!onWater(e, nn) && westOk(e, nn) && !(e > 740 && nn < -1640) && !inPoi(e, nn)) put(e, nn, 0, 0.95, 0.1);
      } else {
        const e = LOOP_NS[Math.floor(r() * LOOP_NS.length)]!;
        const nn = GRID_S + along * (2000 - GRID_S);
        if (e < 1300 && !onWater(e, nn) && westOk(e, nn) && !parkland(e, nn) && !inPoi(e, nn)) put(e, nn, 0, 0.95, 0.1);
      }
    },
  });
  prims.push({
    // Under its share of the shore's length, so the long lake doesn't drain points from the city.
    weight: 11500,
    sample: () => {
      const nn = MAP_S + r() * (2100 - MAP_S);
      put(shoreE(nn) + 30 + r() * r() * 1500, nn, -0.4, 0.97, 0.12 + r() * 0.2, MODE.SHIMMER, r());
    },
  });

  // ---- Buckingham Fountain: pool with its four bays, lawn ring and plaza, three marble tiers, four sea-horse pairs ----
  // Drawn in seen metres like the Art Institute: FX in plan and height alike, so the tiers keep their real proportions.
  const [fe, fn] = FOUNTAIN.center as [number, number];
  const total = prims.reduce((s, p) => s + p.weight, 0);
  const cdf = cumulative(prims.map((p) => p.weight / total));
  const fountainN = Math.floor(n * 0.14);
  const fountainEnd = Math.min(n, fountainN);
  const base = w.i;
  const FS = VM / WM;
  const KW = FX * WM;
  type V3 = [number, number, number];
  const MARBLE: V3 = [0.86, 0.47, 0.4];
  const BRONZE: V3 = [0.22, 0.66, 0.55];
  const LAWN: V3 = [0.24, 0.58, 0.26];
  const GRANITE: V3 = [0.78, 0.5, 0.45];
  const POOLW: V3 = [0.14, 0.48, 0.46];
  const P = FOUNTAIN.pool;
  const [T1, T2, T3] = FOUNTAIN.basins as [{ r: number; y: number }, { r: number; y: number }, { r: number; y: number }];
  const W1 = T1.y - 0.3;
  const W2 = T2.y - 0.3;
  const W3 = T3.y - 0.2;
  /** e east, n north, z up: real metres from the centre at pool water level. */
  const at = (e: number, nn: number, z: number, rgb: V3, bright: number) => put(fe + e * FX, fn + nn * FX, (z * FX) / FS, 0, bright, MODE.TINT, 0, ...rgb);
  const polar = (rad: number, a: number, z: number, rgb: V3, bright: number) => at(Math.cos(a) * rad, Math.sin(a) * rad, z, rgb, bright);
  /** A stream from a to b, peaking `peak` m over the higher end; FOUNTAIN mode flies it and drops it into b's basin. */
  const water = (a: V3, b: V3, peak: number, bright: number) => {
    const vy = Math.sqrt(12 * (Math.max(a[2], b[2]) + peak - a[2]) * KW);
    const sEnd = (vy + Math.sqrt(Math.max(0, vy * vy - 12 * (b[2] - a[2]) * KW))) / 6;
    const { u, k } = fountainU(sEnd / (vy / 3), r());
    const s = (k * vy) / 3;
    const [x, y, z] = planToWorld(fe + a[0] * FX, fn + a[1] * FX, (a[2] * FX) / FS);
    w.put(x, y, z, 0.97, bright, MODE.FOUNTAIN, u, ((b[1] - a[1]) * KW) / s, vy, ((b[0] - a[0]) * KW) / s);
  };
  const ring = (rad: number, a: number, z: number): V3 => [Math.cos(a) * rad, Math.sin(a) * rad, z];
  /** Circle with a chamfered rectangular bay on each axis, as one closed path; equal vertex counts for every size. */
  const bayRing = (rad: number, half: number, depth: number, ch: number) => {
    const pts: Pt[] = [];
    const d = Math.asin(half / rad);
    const foot = Math.sqrt(rad * rad - half * half);
    for (let k = 0; k < 4; k++) {
      const a0 = (k * Math.PI) / 2;
      const rot = (u: number, v: number): Pt => [u * Math.cos(a0) - v * Math.sin(a0), u * Math.sin(a0) + v * Math.cos(a0)];
      const out = rad + depth;
      pts.push(rot(foot, -half), rot(out - ch, -half), rot(out, -half + ch), rot(out, half - ch), rot(out - ch, half), rot(foot, half));
      for (let i = 1; i < 16; i++) {
        const a = a0 + d + ((Math.PI / 2 - 2 * d) * i) / 16;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
    }
    return pts;
  };
  const B = P.bay;
  const poolRing = bayRing(P.r, B.half, B.depth, B.chamfer);
  const lawnRing = bayRing(P.r + P.lawn, B.half + P.lawn, B.depth, B.chamfer + 2);
  const lawnPlan = lawnRing.map(([e, nn]) => [fe + e! * FX, fn + nn! * FX]);
  const segCdf = cumulative(poolRing.map((p, i) => Math.hypot(poolRing[(i + 1) % poolRing.length]![0]! - p[0]!, poolRing[(i + 1) % poolRing.length]![1]! - p[1]!)));
  const along = (path: Pt[], i: number, t: number): Pt => {
    const p = path[i]!;
    const q = path[(i + 1) % path.length]!;
    return [p[0]! + (q[0]! - p[0]!) * t, p[1]! + (q[1]! - p[1]!) * t];
  };
  const blob = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): V3 => {
    const th = Math.acos(1 - 2 * r());
    const ph = r() * Math.PI * 2;
    return [cx + rx * Math.sin(th) * Math.cos(ph), cy + ry * Math.sin(th) * Math.sin(ph), cz + rz * Math.cos(th)];
  };
  const fan = (c: V3, a: V3, b: V3): V3 => {
    const s = r();
    const t = r() * (1 - 0.3 * s);
    return [c[0] + (a[0] - c[0]) * t + (b[0] - a[0]) * t * s, c[1] + (a[1] - c[1]) * t + (b[1] - a[1]) * t * s, c[2] + (a[2] - c[2]) * t + (b[2] - a[2]) * t * s];
  };
  /** One rearing Art Deco sea horse in its own frame: f forward, l left, z up (m); returns a point and its brightness. */
  const seaHorse = (): [V3, number] => {
    const q = r();
    const tube = (p: V3, rad: number): V3 => {
      const c = r() * Math.PI * 2;
      return [p[0], p[1] + Math.cos(c) * rad, p[2] + Math.sin(c) * rad];
    };
    if (q < 0.2) return [blob(0.25, 0, 1.5, 0.62, 0.48, 0.8), 0.45 + 0.2 * r()]; // chest and barrel
    if (q < 0.32) {
      const t = r();
      return [tube([0.45 + 0.5 * t - 0.12 * Math.sin(Math.PI * t), 0, 2.1 + 0.85 * t], 0.26), 0.55]; // neck
    }
    if (q < 0.42) return [blob(1.22, 0, 2.92, 0.48, 0.21, 0.24), 0.75]; // head
    if (q < 0.46) return [blob(1.62, 0, 2.76, 0.15, 0.15, 0.13), 0.9]; // muzzle
    if (q < 0.48) return [blob(1.0, r() < 0.5 ? -0.1 : 0.1, 3.25, 0.06, 0.05, 0.1), 0.85]; // ears
    if (q < 0.58) {
      // Stepped deco mane down the back of the neck, its edge bright.
      const t = r();
      const h = r();
      return [[0.35 + 0.55 * t - 0.25 - 0.3 * h, 0, 2.3 + 0.85 * t + 0.2 * h], h > 0.8 ? 0.95 : 0.6];
    }
    if (q < 0.7) {
      // Forelegs raised and bent, ending in webbed fins.
      const side = r() < 0.5 ? -0.28 : 0.28;
      const t = r();
      if (r() < 0.35) return [fan([1.2, side, 0.95], [1.65, side * 1.6, 0.7], [1.5, side * 1.6, 1.25]), 0.8];
      const p: V3 = t < 0.5 ? [0.6 + 1.1 * t, side, 1.3 + 0.3 * t] : [1.15 + 0.1 * (t - 0.5), side, 1.45 - 1.0 * (t - 0.5)];
      return [tube(p, 0.12), 0.6];
    }
    if (q < 0.9) {
      // Fish tail: sweeps back low and curls up behind, thinning to the fluke.
      const t = r();
      const p: V3 = [-0.2 - 1.6 * t + 0.4 * t ** 3, 0.15 * Math.sin(t * 3), 0.75 - 0.35 * Math.sin(Math.PI * t) + 1.5 * t ** 3];
      return [tube(p, 0.34 * (1 - 0.7 * t)), 0.5 + 0.2 * t];
    }
    if (q < 0.95) return [fan([-1.4, 0.15, 2.25], [-1.9, 0.15, 2.8], [-1.05, 0.15, 2.95]), 0.85]; // fluke
    const side = r() < 0.5 ? -1 : 1;
    return [fan([0.1, side * 0.45, 1.9], [-0.7, side * 0.85, 2.6], [-0.9, side * 0.7, 1.7]), 0.7]; // flank fins
  };
  const fountainPoint = (k: number) => {
    // Golden-ratio strata keep each part's share exact in any count, the detail variant's included.
    const q = (k * 0.6180339887498949) % 1;
    const a = r() * Math.PI * 2;
    if (q < 0.05) {
      // Pool coping on the bayed outline, the inner lip brighter.
      const [e, nn] = along(poolRing, pick(segCdf, r), r()) as [number, number];
      const lip = r() < 0.6;
      const s = lip ? 1 : 1 + 0.6 / P.r;
      return at(e * s, nn * s, 0.5, MARBLE, lip ? 0.85 : 0.4);
    }
    if (q < 0.09) {
      const rr = Math.sqrt(T1.r ** 2 + r() * (P.r ** 2 - T1.r ** 2));
      return polar(rr, a, 0, POOLW, 0.25 + 0.2 * r());
    }
    if (q < 0.13) {
      // Lawn ring between the coping and the plaza, following the bays.
      const i = pick(segCdf, r);
      const t = r();
      const [e0, n0] = along(poolRing, i, t);
      const [e1, n1] = along(lawnRing, i, t);
      const s = 0.15 + 0.85 * r();
      return at(e0! + (e1! - e0!) * s, n0! + (n1! - n0!) * s, 0.4, LAWN, 0.4 + 0.25 * r());
    }
    if (q < 0.15) {
      // Pink granite plaza, thinning outward so it fades into the park instead of ending on a hard edge.
      const rr = P.r + P.lawn + r() ** 1.6 * (P.plaza - P.r - P.lawn);
      const e = Math.cos(a) * rr;
      const nn = Math.sin(a) * rr;
      if (inside(lawnPlan, fe + e * FX, fn + nn * FX) || onWater(fe + e * FX, fn + nn * FX)) return;
      return at(e, nn, 0.4, GRANITE, (0.2 + 0.3 * r()) * (1 - rr / P.plaza));
    }
    if (q < 0.24) {
      // Lower tier: rusticated wall with coursing, sixteen buttresses with caps, coping, its basin's water.
      const roll = r();
      if (roll < 0.25) return polar(T1.r + (r() < 0.5 ? 0.25 : -0.4), a, T1.y, MARBLE, 0.85);
      if (roll < 0.5) {
        const z = r() * T1.y;
        const course = Math.abs(z * 2.5 - Math.round(z * 2.5)) < 0.08;
        return polar(T1.r, a, z, MARBLE, course ? 0.5 : 0.25);
      }
      if (roll < 0.8) {
        const b = ((Math.floor(r() * 16) + 0.5) / 16) * Math.PI * 2;
        const z = r() * (T1.y + 0.5);
        const cap = z > T1.y + 0.25;
        const off = (r() - 0.5) * 1.0;
        const out = T1.r + 0.15 + r() * 0.55;
        return at(Math.cos(b) * out - Math.sin(b) * off, Math.sin(b) * out + Math.cos(b) * off, z, MARBLE, cap ? 0.95 : 0.55);
      }
      if (roll < 0.86) return polar(T1.r + 0.5, a, 0.05, MARBLE, 0.4);
      return polar(T2.r + 0.6 + r() * (T1.r - T2.r - 1), a, W1, POOLW, 0.12 + 0.1 * r());
    }
    if (q < 0.3) {
      // Middle tier: a flared wall rising out of the lower basin, twelve rounded lobes, coping, water.
      const roll = r();
      if (roll < 0.28) return polar(T2.r + (r() < 0.5 ? 0.2 : -0.35), a, T2.y, MARBLE, 0.85);
      if (roll < 0.6) {
        const t = r();
        const lobe = Math.abs(Math.cos(a * 6));
        return polar(T2.r - 0.7 * (1 - t) ** 2 + 0.3 * lobe, a, W1 + t * (T2.y - W1), MARBLE, 0.25 + 0.35 * lobe ** 8);
      }
      if (roll < 0.8) {
        const b = ((Math.floor(r() * 12) + 0.5) / 12) * Math.PI * 2;
        return polar(T2.r + 0.25, b + (r() - 0.5) * 0.08, W1 + r() * (T2.y + 0.4 - W1), MARBLE, 0.6);
      }
      return polar(T3.r * 0.6 + r() * (T2.r - T3.r * 0.6 - 0.4), a, W2, POOLW, 0.12 + 0.1 * r());
    }
    if (q < 0.335) {
      // Top bowl on its stem: flared underside, bright rim, water, the central nozzle's finial.
      const roll = r();
      if (roll < 0.3) return polar(T3.r + (r() < 0.5 ? 0.1 : -0.2), a, T3.y, MARBLE, 0.95);
      if (roll < 0.65) {
        const t = r();
        return polar(1.0 + (T3.r - 1.0) * t, a, 6.0 + (T3.y - 6.0) * t ** 1.6, MARBLE, 0.35 + 0.2 * t);
      }
      if (roll < 0.85) {
        const z = W2 + r() * (6.0 - W2);
        return polar(z < W2 + 0.5 ? 1.6 : 1.0, a, z, MARBLE, 0.45);
      }
      if (roll < 0.93) return polar(r() * (T3.r - 0.3), a, W3, POOLW, 0.2);
      const t = r();
      return polar(0.6 * (1 - t), a, W3 + t * 1.0, MARBLE, 0.8);
    }
    if (q < 0.505) {
      // Sea-horse pairs: two rearing horses on a rock, angled apart, facing out over the plaza.
      const s = FOUNTAIN.seahorses[Math.floor(r() * 4)]!;
      const [ce, cn] = [Math.cos(s.angle) * s.r, Math.sin(s.angle) * s.r];
      const toWorld = (f: number, l: number, z: number, yaw: number, rgb: V3, bright: number) => {
        const h = s.angle + yaw;
        at(ce + Math.cos(h) * f - Math.sin(h) * l, cn + Math.sin(h) * f + Math.cos(h) * l, z, rgb, bright);
      };
      if (r() < 0.08) {
        const [f, l, z] = blob(0, 0, 0.15, 1.9, 2.6, 0.35);
        return toWorld(f, l, Math.max(0, z), 0, BRONZE, 0.2 + 0.15 * r());
      }
      const side = r() < 0.5 ? -1 : 1;
      const [[f, l, z], bright] = seaHorse();
      return toWorld(f, l + side * 1.3, z, side * 0.35, BRONZE, bright);
    }
    if (q < 0.52) {
      // Small spray figures on the axes, in front of the bays.
      const b = (Math.floor(r() * 4) * Math.PI) / 2;
      const t = r();
      return at(Math.cos(b) * FOUNTAIN.axisJets.r + Math.cos(a) * 0.5 * (1 - 0.4 * t), Math.sin(b) * FOUNTAIN.axisJets.r + Math.sin(a) * 0.5 * (1 - 0.4 * t), t * 1.1, BRONZE, t > 0.85 ? 0.85 : 0.5);
    }
    const j = () => (r() - 0.5) * 0.3;
    if (q < 0.63) {
      // Central jet, 150 ft at peak, its plume falling back into the top bowl and the middle basin.
      const rho = Math.min(T2.r - 0.5, Math.abs(gauss(r)) * 2.2);
      return water([j() * 0.4, j() * 0.4, W3 + 1.0], ring(rho, a, rho < T3.r ? W3 : W2), (FOUNTAIN.jetM - W3 - 1) * (0.78 + 0.22 * r()), 0.6 + 0.35 * r());
    }
    if (q < 0.73) {
      // Lower tier rim: twenty-four jets arching inward into the middle basin, the crown seen from the plaza.
      const b = ((Math.floor(r() * 24) + 0.5) / 24) * Math.PI * 2;
      return water(ring(T1.r - 0.3, b, T1.y + 0.1), ring(T2.r - 1.2 + j(), b + j() * 0.05, W2), 7 + j() * 2, 0.55 + 0.35 * r());
    }
    if (q < 0.8) {
      const b = ((Math.floor(r() * 16) + 0.5) / 16) * Math.PI * 2;
      return water(ring(T2.r - 0.3, b, T2.y + 0.1), ring(T3.r + 0.9 + j(), b + j() * 0.05, W2), 6 + j() * 2, 0.55 + 0.35 * r());
    }
    if (q < 0.83) {
      const b = ((Math.floor(r() * 8) + 0.5) / 8) * Math.PI * 2;
      return water(ring(T3.r - 0.2, b, T3.y + 0.1), ring(T3.r + 3.2 + j(), b + j() * 0.05, W2), 2.5 + j(), 0.5 + 0.3 * r());
    }
    if (q < 0.88) {
      // Sheets spilling over each tier's coping.
      const t = r();
      const [rim, low] = t < 0.45 ? [T1, 0] : t < 0.8 ? [T2, W1] : [T3, W2];
      return water(ring(rim.r + 0.15, a, rim.y), ring(rim.r + 0.7 + r() * 0.3, a, low), 0.15, 0.35 + 0.25 * r());
    }
    if (q < 0.94) {
      // Each sea horse spouts from its mouth, out and down into the pool.
      const s = FOUNTAIN.seahorses[Math.floor(r() * 4)]!;
      const side = r() < 0.5 ? -1 : 1;
      const h = s.angle + side * 0.35;
      const [me, mn] = [Math.cos(s.angle) * s.r + Math.cos(h) * 1.75 - Math.sin(h) * side * 1.3, Math.sin(s.angle) * s.r + Math.sin(h) * 1.75 + Math.cos(h) * side * 1.3];
      // Apex stays near the mouth so the jet leaves flat and falls into the pool.
      const reach = 6.5 + j() * 5;
      const spread = j() * 2;
      return water([me, mn, 2.75], [me + Math.cos(h) * reach - Math.sin(h) * spread, mn + Math.sin(h) * reach + Math.cos(h) * spread, 0], 0.5 + j(), 0.5 + 0.35 * r());
    }
    // Axis figures throw a fan of spray, wider than tall.
    const b = (Math.floor(r() * 4) * Math.PI) / 2;
    const [ae, an] = [Math.cos(b) * FOUNTAIN.axisJets.r, Math.sin(b) * FOUNTAIN.axisJets.r];
    const reach = 1.5 + r() * 3;
    return water([ae, an, 1.1], [ae + Math.cos(a) * reach, an + Math.sin(a) * reach, 0], 0.6 + r() * 0.9, 0.45 + 0.35 * r());
  };
  // Its own stream, so reshaping the fountain never reshuffles the rest of the city.
  const cityR = r;
  r = mulberry((ctx.seed ?? 0) * 13 + 5);
  while (w.i < base + fountainEnd) fountainPoint(w.i - base);
  r = cityR;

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
  // Rim, spokes, hub and gondolas turn (MODE.ROTATE about the hub); the legs stand still.
  const [hubX, hubY] = planToWorld(we, wn, WHEEL.hub);
  const spin = (e: number, nn: number, h: number, hue: number, bright: number, u = 0, pivot = 0) => put(e, nn, h, hue, bright, MODE.ROTATE, u, hubX, hubY, pivot);
  // USS Chicago's stockless anchor (owner photos): paddle flukes up, shank to a shackle, chain hanging left.
  // Its plane runs north-south; x is across the plane, d the east-west thickness.
  const anchorPoint = (): void => {
    const [ae, an] = ANCHOR.c as [number, number];
    const wd = ANCHOR.H * (VM / WM) * 0.9;
    const at = (x: number, y: number, d = 0.06, bright = 1, hue = 0.02) =>
      put(ae + (r() - 0.5) * d * wd, an + x * wd, y * ANCHOR.H, hue, bright * 0.5);
    const q = r();
    if (q < 0.06) return at((r() * 2 - 1) * 0.42, r() * 0.05, 0.5, 0.5, 0.08);
    if (q < 0.16) {
      const x = (r() * 2 - 1) * 0.3;
      return at(x, 0.04 + r() * (0.16 - 0.1 * (x / 0.3) ** 2), 0.14);
    }
    if (q < 0.26) {
      // Arms sweeping from the crown out to each fluke's foot.
      const s = r() < 0.5 ? -1 : 1, t = r();
      return at(s * (0.04 + 0.12 * t), 0.1 + 0.1 * t + (r() - 0.5) * 0.05, 0.08);
    }
    if (q < 0.6) {
      // Flukes lean out to a rounded tip, mostly outline so they read at few points.
      const s = r() < 0.5 ? -1 : 1, cx = (t: number) => s * (0.14 + 0.16 * t);
      if (r() < 0.14) {
        const a = r() * Math.PI * 2;
        return at(cx(0.67) + Math.cos(a) * 0.022, 0.17 + 0.5 * 0.67 + Math.sin(a) * 0.04, 0.08);
      }
      const t = r(), u = r() < 0.75 ? (r() < 0.5 ? -1 : 1) : r() * 2 - 1;
      const w = 0.115 * Math.min(1, 0.45 + t * 1.4) * (t < 0.84 ? 1 : Math.sqrt(1 - ((t - 0.84) / 0.16) ** 2));
      return at(cx(t) + u * w, 0.17 + 0.5 * t, 0.08);
    }
    if (q < 0.76) return at((r() - 0.5) * 0.08, 0.12 + r() * 0.72, 0.07);
    if (q < 0.84) {
      const a = r() * Math.PI * 2;
      return at(Math.cos(a) * 0.06, 0.9 + Math.sin(a) * 0.09, 0.04);
    }
    if (q < 0.88) return at((r() * 2 - 1) * 0.1, 0.97, 0.04);
    // Chain hangs on the north side: the pier is approached from the west, so north is left.
    const t = r(), a = r() * Math.PI * 2;
    const [px, py] = [0.07 + 0.07 * t, 0.92 - 0.38 * t];
    return (Math.floor(t * 6) % 2 ? at(px, py + Math.sin(a) * 0.035, 0.05) : at(px + Math.cos(a) * 0.025, py + Math.sin(a) * 0.035, 0.015));
  };
  // Two poles at the anchor's sides (right one closer), flags streaming south, rippled and dim.
  const flagPoint = (): void => {
    const [ae, an] = ANCHOR.c as [number, number];
    const wd = ANCHOR.H * (VM / WM) * 0.9;
    const q = r(), left = r() < 0.5, x0 = left ? 0.85 : -0.85, top = 2.5, fw = 0.45, fh = 0.28;
    if (q < 0.3) return put(ae + (r() - 0.5) * 0.015 * wd, an + (x0 + (r() - 0.5) * 0.015) * wd, r() * top * ANCHOR.H, 0.1, 0.3);
    const s = r(), v = r(), ph = left ? 0 : 1.7;
    const x = x0 - s * fw, y = top - 0.03 - v * fh;
    const e = ae + 0.05 * Math.sin(s * 8 + ph) * s * wd;
    const yy = (y + 0.015 * Math.sin(s * 8 + ph + 1) * s) * ANCHOR.H;
    const tint = (c: [number, number, number]) => put(e, an + x * wd, yy, 0, 0.4, MODE.TINT, 0, ...c);
    const WHITE: [number, number, number] = [0.9, 0.9, 0.85];
    if (left) {
      const dx = (s - 0.5) / 0.5, dy = (v - 0.5) / 0.5, rr = Math.hypot(dx, dy * 1.5);
      return tint(rr < 0.3 ? (rr > 0.2 ? [0.2, 0.3, 0.7] : [0.75, 0.5, 0.15]) : WHITE);
    }
    if (s < 0.4 && v < 0.54) return tint(r() < 0.3 ? WHITE : [0.1, 0.15, 0.55]);
    return tint(Math.floor(v * 13) % 2 ? WHITE : [0.75, 0.1, 0.12]);
  };
  const pierPoint = () => {
    const sc = r();
    if (sc < 0.07) return anchorPoint();
    if (sc < 0.12) return flagPoint();
    const q = r();
    if (q < 0.5) {
      const side = r() < 0.5 ? -1 : 1;
      if (q < 0.17) {
        const [e, nn, h] = rimAt(r() * Math.PI * 2, side);
        spin(e, nn, h, 0.05, 0.75 + r() * 0.2);
      } else if (q < 0.27) {
        const a = (Math.floor(r() * 42) * Math.PI * 2) / 42;
        const [e, nn, h] = rimAt(a, side, WHEEL.r * r());
        spin(e, nn, h, 0.08, 0.4 + r() * 0.2);
      } else if (q < 0.39) {
        // Gondolas hang just inside the rim, one per spoke, lit.
        const k = Math.floor(r() * 42);
        const [, nn, h] = rimAt((k * Math.PI * 2) / 42, 0, WHEEL.r - 2.5);
        spin(we + (r() - 0.5) * 3, nn + (r() - 0.5) * 4, h - 1.5 + (r() - 0.5) * 2.5, r() < 0.5 ? 0.02 : 0.9, 0.9, 0.5 + k / 84, (WHEEL.r - 2.5) * VM);
      } else if (q < 0.42) {
        spin(we + (r() - 0.5) * WHEEL.halfDepth * 2, wn + (r() - 0.5) * 4, WHEEL.hub + (r() - 0.5) * 3, 0.1, 1);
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

  // ---- fireworks: per launch slot, stars of FW_TRAIL points (head + trail) on a Fibonacci sphere ----
  {
    const per = Math.floor((n * FW_SHARE) / FW_SLOTS);
    const stars = Math.max(1, Math.ceil(per / FW_TRAIL));
    const R = FW_R_M * WM;
    const gold = Math.PI * (3 - Math.sqrt(5));
    for (let k = 0; k < FW_SLOTS && !w.full; k++) {
      const b = FW_BURSTS[k % FW_BURSTS.length]!;
      const [cx, cy, cz] = planToWorld(b.e + (r() - 0.5) * 70, b.n + (r() - 0.5) * 70, 0);
      const spin = r() * Math.PI * 2;
      for (let i = 0; i < stars && !w.full; i++) {
        const y = 1 - (2 * (i + 0.5)) / stars;
        const ring = Math.sqrt(1 - y * y);
        const a = i * gold + spin;
        // hue carries the star's rank, u its slot and trail sample; the shader shapes each kind from them.
        for (let j = 0; j < FW_TRAIL && i * FW_TRAIL + j < per; j++)
          w.put(cx, cy, cz, (i + 0.5) / stars, 1, MODE.FIREWORK, (k * FW_TRAIL + j + 0.5) / (FW_SLOTS * FW_TRAIL), Math.cos(a) * ring * R, y * R, Math.sin(a) * ring * R);
      }
    }
  }

  // ---- boats: a launch barge under each burst, plus spectators on the lake and in the harbour ----
  {
    type Boat = { e: number; n: number; len: number; wid: number; ang: number; barge: boolean };
    const boats: Boat[] = FW_BURSTS.map((b) => ({ e: b.e, n: b.n, len: 110, wid: 26, ang: 0.2 + (r() - 0.5) * 0.3, barge: true }));
    for (let guard = 0; boats.length < FW_BURSTS.length + BOAT_COUNT && guard < 400; guard++) {
      const e = 1500 + r() * 1700;
      const nn = 250 + r() * 1100;
      const wet = e > shoreE(nn) + 80 && !inside(plan.pier, e, nn);
      if (!wet || boats.some((o) => Math.hypot(o.e - e, o.n - nn) < (o.barge ? BOAT_CLEAR_M : 90))) continue;
      boats.push({ e, n: nn, len: 24 + r() * 20, wid: 8 + r() * 4, ang: r() * Math.PI, barge: false });
    }
    const boatEnd = w.i + Math.floor(n * BOAT_SHARE);
    const bargeShare = 0.55;
    while (w.i < boatEnd && !w.full) {
      const bt = boats[r() < bargeShare ? Math.floor(r() * FW_BURSTS.length) : FW_BURSTS.length + Math.floor(r() * (boats.length - FW_BURSTS.length))]!;
      const ca = Math.cos(bt.ang);
      const sa = Math.sin(bt.ang);
      const at = (a: number, c: number, h: number, hue: number, bright: number) => {
        const la = a * bt.len;
        const lc = c * bt.wid;
        put(bt.e + la * ca - lc * sa, bt.n + la * sa + lc * ca, h, hue, bright, 0, r());
      };
      const q = r();
      if (q < 0.5) {
        // Hull outline: pointed bow, square stern.
        const a = r() * 2 - 1;
        const half = a > 0.55 ? (1 - a) / 0.45 : 1;
        at(a, (r() < 0.5 ? -1 : 1) * 0.5 * half, 0.4, 0.02, 0.4 + r() * 0.2);
      } else if (q < 0.75) {
        at(r() * 2 - 1, (r() - 0.5) * 0.9, 0.9, 0.02, 0.18 + r() * 0.12);
      } else if (bt.barge) {
        // Mortar racks along the deck, and a deckhouse at one end.
        if (r() < 0.6) at(-0.7 + r() * 1.1, (r() - 0.5) * 0.7, 1.5 + r() * 3, 0.02, 0.3 + r() * 0.2);
        else at(-0.9 + r() * 0.2, (r() - 0.5) * 0.7, 3 + r() * 5, 0.02, 0.45);
      } else {
        // Cabin and mast with a running light.
        const lit = r() < 0.4;
        at(0.05 + (r() - 0.5) * 0.3, (r() - 0.5) * 0.4, lit ? 9 : 2 + r() * 3, lit ? 0.12 : 0.02, lit ? 0.85 : 0.35);
      }
    }
  }

  // ---- the helicopter hovering over the lakefront: tap target for the fly-by's pilot egg ----
  // Copies for other pilots get their own stream so the main craft and later sections keep their draws.
  const bakeHeli = (mode: number, count: number, r: () => number) => {
    const heliEnd = w.i + count;
    const start = heliPose(HELI_LOOP, 0);
    const [fe, fn, le, ln] = [0, 1, 1, 0];
    const [hubX, hubY, hubZ] = planToWorld(start.e, start.n, start.h);
    // Model metres (forward, right, up); height is shrunk by the city's vertical stretch so the craft keeps its shape.
    const hp = (f: number, l: number, v: number, bright: number, u = 0) => {
      const [x, y, z] = planToWorld(start.e + (f * fe + l * le) * HELI.scale, start.n + (f * fn + l * ln) * HELI.scale, start.h + (v * HELI.scale) / (VM / WM));
      w.put(x, y, z, 0.1, bright, mode, u, hubX, hubY, hubZ);
    };
    const ROTOR = 6;
    while (w.i < heliEnd && !w.full) {
      const q = r();
      if (q < 0.34) {
        // Cabin: an ellipsoid shell, glassier toward the nose.
        const z = r() * 2 - 1, t = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
        const f = 0.3 + 2.6 * z, l = 1.25 * s * Math.cos(t), v = 1.4 * s * Math.sin(t);
        hp(f, l, v, f > 1.3 && v > -0.2 ? 1 : 0.7 + r() * 0.2);
      } else if (q < 0.46) {
        const f = -2.2 - r() * 5.8;
        hp(f, (r() - 0.5) * 0.4, 0.5 + (r() - 0.5) * (0.5 - 0.04 * (f + 2.2)), 0.8);
      } else if (q < 0.52) {
        // Tail fin and stabiliser.
        if (r() < 0.7) hp(-7.2 - r() * 1.1, 0, 0.6 + r() * 2.1, 0.9);
        else hp(-7.6 - r() * 0.6, (r() * 2 - 1) * 1.3, 0.7, 0.85);
      } else if (q < 0.58) {
        // Tail rotor: two crossed blades and a faint rim, in the heli's vertical plane.
        const t = r() * Math.PI * 2;
        if (r() < 0.7) {
          const k = Math.floor(r() * 4), rho = 0.15 + r() * (TAIL.r - 0.15), a = (k * Math.PI) / 2;
          hp(TAIL.f + rho * Math.cos(a), TAIL.l + (r() - 0.5) * 0.1, TAIL.v + rho * Math.sin(a), 0.7, TAIL_U.blade + r() * 0.08);
        } else hp(TAIL.f + TAIL.r * Math.cos(t), TAIL.l, TAIL.v + TAIL.r * Math.sin(t), 0.4, TAIL_U.rim + r() * 0.08);
      } else if (q < 0.7) {
        const side = r() < 0.5 ? -1 : 1;
        if (r() < 0.65) hp((r() * 2 - 1) * 2.6, side * 1.5, -1.8, 0.9);
        else hp((r() < 0.5 ? -1 : 1) * 0.9, side * (1.5 - 0.35 * r()), -1.8 + 1.1 * r(), 0.8);
      } else if (q < 0.73) hp(0, 0, 1.3 + r() * 0.7, 0.9);
      else if (q < 0.9) {
        // Two crossed blades, spinning.
        const k = Math.floor(r() * 4), rho = 0.6 + r() * (ROTOR - 0.6), t = (k * Math.PI) / 2;
        hp(rho * Math.cos(t) + (r() - 0.5) * 0.25, rho * Math.sin(t) + (r() - 0.5) * 0.25, 2, 1, 0.5 + r() * 0.2);
      } else {
        // A faint rim, so the spin reads as a disc.
        const t = r() * Math.PI * 2;
        hp(ROTOR * Math.cos(t), ROTOR * Math.sin(t), 2, 0.4, 0.8 + r() * 0.15);
      }
    }
  };
  bakeHeli(MODE.HELI, Math.min(HELI_N, Math.floor(n * 0.03)), r);
  for (let c = 0; c < SKY_COPIES; c++) bakeHeli(MODE.HELI_PEER + c, Math.min(HELI_N, Math.floor(n * 0.02)), mulberry(53 + MODE.HELI_PEER + c));

  // ---- Millennium Park: Cloud Gate and Pritzker Pavilion, enlarged like the fountain ----
  // The rink's share comes on top, from filler, so the Bean and Pavilion keep their density.
  const parkEnd = w.i + Math.floor(n * 0.06 / (1 - RINK_Q));
  const [be, bn] = BEAN.center as [number, number];
  const [pe0, pn0] = PRITZKER.stage as [number, number];
  const px = (m: number) => m * 2.5;
  const [re, rn] = RINK.center as [number, number];
  const [rhe, rhn] = [RINK.half[0]! * RINK.X, RINK.half[1]! * RINK.X];
  const rc = RINK.corner * RINK.X;
  // A point on the rink's rounded outline grown by `out` metres.
  const rinkEdge = (out: number): [number, number] => {
    const [se, sn, cr] = [rhe - rc, rhn - rc, rc + out];
    const lens = [2 * se, 2 * sn, 2 * se, 2 * sn, 2 * Math.PI * cr];
    let s = r() * lens.reduce((a, b) => a + b);
    for (let k = 0; k < 4; k++) {
      if (s < lens[k]!) {
        const t = s - lens[k]! / 2;
        return k === 0 ? [re + t, rn - sn - cr] : k === 1 ? [re + se + cr, rn + t] : k === 2 ? [re - t, rn + sn + cr] : [re - se - cr, rn - t];
      }
      s -= lens[k]!;
    }
    const a = s / cr;
    return [re + Math.sign(Math.cos(a)) * se + Math.cos(a) * cr, rn + Math.sign(Math.sin(a)) * sn + Math.sin(a) * cr];
  };
  // Skaters come from their own stream, so every variant laps the same ones; loopers first, then E-W crossers.
  const skaters = (() => {
    const sr = mulberry(41);
    return Array.from({ length: SKATERS }, (_, k) => {
      const cross = k >= SKATERS - CROSSERS;
      const oe = (sr() - 0.5) * (cross ? 2 : 6);
      const on = (sr() - 0.5) * (cross ? 2 * (rhn - 8) : 8);
      const roomE = rhe - 3 - Math.abs(oe);
      const roomN = rhn - 3 - Math.abs(on);
      // Long semi-axis in plan metres (e, n) and the short one's ratio; most lap the same way, as on a real rink.
      const [ae, an] = cross ? [roomE * (0.75 + 0.2 * sr()), 0] : [0, roomN * (0.55 + 0.4 * sr())];
      const short = cross ? 0.08 + 0.15 * sr() : (roomE * (0.5 + 0.45 * sr())) / an;
      return { e: re + oe, n: rn + on, ae, an, ratio: short * (sr() < 0.8 ? 1 : -1), u: sr() };
    });
  })();
  const rinkPoint = () => {
    const q = r();
    if (q < 0.28) {
      // Skater: a short column of dots, legs to head, that all lap together.
      const s = skaters[Math.floor(r() * SKATERS)]!;
      const [x0, y0, z0] = planToWorld(s.e, s.n, RINK.iceM + (0.4 + r() * 1.4) * RINK.X);
      return w.put(x0, y0, z0, 0.1, 0.9, MODE.SKATE, s.u, s.an * WM, s.ratio, s.ae * WM);
    }
    if (q < 0.55) {
      let e = 0, nn = 0;
      do [e, nn] = [(r() - 0.5) * 2 * rhe, (r() - 0.5) * 2 * rhn];
      while (Math.max(Math.abs(e) - rhe + rc, 0) ** 2 + Math.max(Math.abs(nn) - rhn + rc, 0) ** 2 > rc * rc);
      const sheen = r() < 0.3;
      return put(re + e, rn + nn, RINK.iceM, 0.97, sheen ? 0.5 : 0.22 + r() * 0.2, sheen ? MODE.SHIMMER : 0, r());
    }
    if (q < 0.9) {
      // Dasher boards with a bright top rail.
      const [e, nn] = rinkEdge(0);
      const rail = r() < 0.5;
      return put(e, nn, RINK.iceM + (rail ? 1.1 : r() * 1.1) * RINK.X, 0.97, rail ? 0.95 : 0.55 + r() * 0.2);
    }
    // The plaza's edge, a step up from the ice.
    const [e, nn] = rinkEdge(4 * RINK.X);
    put(e, nn, r() < 0.6 ? 0 : RINK.iceM * r(), 0.05, 0.5 + r() * 0.2);
  };
  /** x east, y up, z north of the stage front, in true metres scaled by PAV. */
  const pav = (x: number, y: number, z: number, hue: number, bright: number, mode = 0) =>
    put(pe0 + x * PAV, pn0 + z * PAV, (Math.max(0, y) * PAV) / 2.2, hue, bright, mode, mode ? r() : 0);
  const pavTint = (x: number, y: number, z: number, rgb: [number, number, number], bright: number) =>
    put(pe0 + x * PAV, pn0 + z * PAV, (y * PAV) / 2.2, 0, bright, MODE.TINT, 0, ...rgb);
  // A point of the lawn's U at fraction f of its half width, as [metres south of the stage, metres east].
  const lawnAt = (f: number): [number, number] => {
    const { W, A0, A1 } = TRELLIS;
    const side = A1 - A0;
    const d = r() * (side * 2 + Math.PI * W);
    if (d < side * 2) return [A0 + (d % side), (d < side ? -1 : 1) * W * f];
    const th = (d - side * 2) / W;
    return [A1 + Math.sin(th) * W * f, -Math.cos(th) * W * f];
  };
  const panelPoint = () => {
    const [ax, ay, deg, L, Wd, k, az] = PANELS[Math.floor(r() * PANELS.length)]!;
    const th = (deg * Math.PI) / 180;
    const [ct, st] = [Math.cos(th), Math.sin(th)];
    // Crisp sheets: half the points on the long edges and free end, a few on seams, the rest a shimmering fill.
    const q = r();
    const s = q < 0.12 ? 1 : r();
    const t = q < 0.12 ? r() * 2 - 1 : q < 0.5 ? (r() < 0.5 ? -1 : 1) : q < 0.6 ? (r() < 0.5 ? -1 / 3 : 1 / 3) : r() * 2 - 1;
    const ph = k * s;
    const along = (L * Math.sin(ph)) / k;
    const back = (L * (1 - Math.cos(ph))) / k;
    // Width flares toward the free end; the sheet twists about its spine and cups, its hollow facing the lawn.
    const half = (Wd / 2) * (0.75 + 0.45 * s) * t;
    const tw = 0.5 * s * Math.sign(ct || 1);
    const [nx, ny, nz] = [-Math.sin(ph) * ct, -Math.sin(ph) * st, Math.cos(ph)];
    const [cx, cy] = [-st * Math.cos(tw) + nx * Math.sin(tw), ct * Math.cos(tw) + ny * Math.sin(tw)];
    const cz = nz * Math.sin(tw);
    const cup = Wd * 0.16 * t * t * (0.4 + s);
    const edge = q < 0.5;
    pav(ax + ct * along + cx * half + nx * cup, ay + st * along + cy * half + ny * cup, az + back + cz * half + nz * cup, 0.02, edge ? 0.95 : q < 0.6 ? 0.6 : 0.25 + 0.25 * r(), edge || q < 0.6 ? 0 : MODE.SHIMMER);
  };
  const stagePoint = () => {
    const { half: H, top: T, depth: D, floor: F, lip } = PROSC;
    const q = r();
    if (q < 0.4) {
      // The proscenium: a bright rectangular frame, echoed at the back wall and tied by the roof's edges.
      const z = r() < 0.7 ? 0 : D;
      const roll = r();
      const bright = z ? 0.55 : 1;
      if (roll < 0.6) return pav(r() < 0.5 ? -H : H, F + r() * (T - F), z, 0.05, bright);
      if (roll < 0.85) return pav((r() * 2 - 1) * H, T, z, 0.05, bright);
      return pav(r() < 0.5 ? -H : H, T, r() * D, 0.05, 0.6);
    }
    if (q < 0.75) {
      // Stage floor, warm under the lights, with a crisp lip and its front face.
      const roll = r();
      if (roll < 0.35) return pav((r() * 2 - 1) * (H + 2), roll < 0.2 ? F : r() * F, -lip, 0.1, 0.9);
      return pav((r() * 2 - 1) * H, F, -lip + r() * (D + lip), 0.1, 0.3 + 0.3 * r());
    }
    // The dark shell inside: back and side walls, dim so the opening reads as a void.
    if (r() < 0.5) return pav((r() * 2 - 1) * H, F + r() * (T - F), D, 0.9, 0.12);
    pav(r() < 0.5 ? -H : H, F + r() * (T - F), r() * D, 0.9, 0.1);
  };
  // Cloud Gate in true metres (x along its 20 m length, y across, z up): a superquadric pebble widest at
  // ZC, clipped by the plaza so its ends overhang small feet, with a tunnel arch and omphalos cut beneath.
  const BH = 10, ZC = 3.8, ARCH = [5.7, 4.1] as const;
  // Radial extent from (0, 0, ZC) along a unit direction: plan kidney (one waisted flank, one fuller end).
  const beanG = (dx: number, dy: number, dz: number) => {
    const ps = Math.atan2(dy, dx);
    const b = 6.4 * (1 + 0.05 * Math.cos(ps)) * (1 - (dy < 0 ? 0.1 * Math.exp(-((Math.cos(ps) / 0.4) ** 2)) : 0));
    const rv = dz > 0 ? (BH - ZC) * (1 + (0.03 * dx) / Math.hypot(dx, dy, dz)) : ZC * 1.3;
    const pl = (Math.abs(dx / 10) ** 2.3 + Math.abs(dy / b) ** 2.3) ** (1 / 2.3);
    return (pl ** 2.15 + Math.abs(dz / rv) ** 2.15) ** (1 / 2.15);
  };
  // Parabolic crown, steep legs: the photo's arch peaks narrower than a semi-ellipse.
  const archZ = (x: number) => (Math.abs(x) >= ARCH[0] ? 0 : ARCH[1] * (1 - Math.abs(x / ARCH[0]) ** 1.8) ** 0.6);
  const navelZ = (x: number, y: number) => 2.6 * Math.exp(-((x / 2.6) ** 2 + (y / 3.2) ** 2));
  const beanDir = (): [number, number, number] => {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    return [s * Math.cos(a), s * Math.sin(a), z];
  };
  // Area weight of the radial projection: rho^3 * |grad G| (G is 1-homogeneous); its max sets the rejection bound.
  const beanW = (d: [number, number, number]) => {
    const g = beanG(...d), rho = 1 / g, eps = 1e-3;
    const p = d.map((c) => c * rho) as [number, number, number];
    const grad = [0, 1, 2].map((k) => {
      const [a, b] = [[...p], [...p]];
      a[k]! += eps;
      b[k]! -= eps;
      return (beanG(a[0]!, a[1]!, a[2]!) - beanG(b[0]!, b[1]!, b[2]!)) / (2 * eps);
    });
    return { p, nz: grad[2]! / Math.hypot(...grad), w: rho ** 3 * Math.hypot(...grad) };
  };
  const beanWMax = (() => {
    let m = 0;
    for (let k = 0; k < 3000; k++) m = Math.max(m, beanW(beanDir()).w);
    return m * 1.05;
  })();
  const beanPut = (x: number, y: number, z: number, hue: number, bright: number, mode = 0, tint = false) =>
    put(be + px(y), bn + px(x), px(z) / 2.2, hue, bright, mode, mode === MODE.SHIMMER ? r() : 0, ...(tint ? [0.6, 0.78, 1] : [0, 0, 0]));
  const beanPoint = () => {
    for (let k = 0; k < 40; k++) {
      if (r() < 0.3) {
        // Underside: the arch vault swept across the full depth, lifting into the dark navel dome.
        const [x, y] = [(r() * 2 - 1) * ARCH[0], (r() * 2 - 1) * 7];
        const z = archZ(x) + navelZ(x, y);
        // Arc-length weight (capped at the vertical feet), so the steep walls aren't sparse.
        const arc = Math.hypot(1, (archZ(x + 0.01) - archZ(x - 0.01)) / 0.02);
        const g = beanG(x, y, z - ZC);
        if (g > 1 || r() * 4 > arc) continue;
        // The lip where vault meets skin catches light, so the arch reads crisply from the side.
        if (g > 0.93) return beanPut(x, y, z, 0.07, 0.65 + r() * 0.25);
        return beanPut(x, y, z, 0.07, navelZ(x, y) > 0.6 ? 0.18 + r() * 0.15 : 0.3 + r() * 0.2);
      }
      const { p, nz, w } = beanW(beanDir());
      const [x, y, dz] = p;
      const z = dz + ZC;
      if (r() * beanWMax > w || z < 0 || z < archZ(x)) continue;
      // Mirror: sky on the crown with a skyline band across its upper third, the overhang facing the dark plaza.
      const zf = z / BH;
      const band = zf > 0.62 && zf < 0.78 && r() < 0.6;
      if (zf > 0.5 && nz > 0.1) return beanPut(x, y, z, 0, band ? 1 : 0.6 + r() * 0.3, band ? MODE.SHIMMER : MODE.TINT, true);
      if (nz > -0.3) return beanPut(x, y, z, 0.02, 0.5 + r() * 0.25);
      return beanPut(x, y, z, 0.07, 0.3 + r() * 0.2);
    }
  };
  const parkPoint = () => {
    const q0 = r();
    if (q0 < RINK_Q) return rinkPoint();
    const q = (q0 - RINK_Q) / (1 - RINK_Q);
    if (q < 0.22) {
      beanPoint();
    } else if (q < 0.48) {
      panelPoint();
    } else if (q < 0.6) {
      stagePoint();
    } else if (q < 0.68) {
      // Fixed seating: straight rows cut by aisles, bowed slightly toward the stage.
      const row = Math.floor(r() * 18);
      const x = (r() * 2 - 1) * 30;
      if ([-20, -10, 10, 20].some((ax) => Math.abs(x - ax) < 1.2)) return;
      pav(x, 0.4 + row * 0.12, -(PROSC.lip + 5 + row * 2.6) + x * x * 0.004, 0.05, 0.3 + (row % 2) * 0.15);
    } else if (q < 0.76) {
      // The Great Lawn: open grass inside the trellis, its edge path a faint line.
      const [pa, pb] = lawnAt(r() < 0.25 ? 1.04 : Math.sqrt(r()));
      if (pa < PROSC.lip + 55 && Math.abs(pb) < 32) return;
      pavTint(pb, 0.1, -pa, [0.22, 0.75, 0.3], 0.45);
    } else if (q < 0.81) {
      // Pylons: slim columns carrying the pipe ends, lit at the top.
      const [pa, pb] = PYLONS[Math.floor(r() * PYLONS.length)]!;
      const top = r() < 0.25;
      pav(pb + (r() - 0.5) * 0.8, top ? TRELLIS.pylon : r() * TRELLIS.pylon, -pa, top ? 0.1 : 0.02, top ? 1 : 0.55 + r() * 0.25);
    } else {
      // Trellis: each pipe straight in plan, arching between pylon tops, so the two families read as a clean lattice.
      const [p0, p1] = PIPES[Math.floor(r() * PIPES.length)]!;
      const [a0, b0] = PYLONS[p0]!;
      const [a1, b1] = PYLONS[p1]!;
      const t = r();
      const len = Math.hypot(a1 - a0, b1 - b0);
      pav(b0 + (b1 - b0) * t, TRELLIS.pylon + len * TRELLIS.rise * Math.sin(Math.PI * t), -(a0 + (a1 - a0) * t), 0.02, 0.7 + r() * 0.25);
    }
  };
  while (w.i < parkEnd && !w.full) parkPoint();

  // ---- Museum Campus: each modelled in metres about its anchor (u east, v north), the outline from OSM ----
  const museums = (["field", "shedd", "adler"] as const).map((key) => {
    const [ce, cn] = MUSEUM_PLAN[key];
    const X = MUSEUM_X[key];
    const ring = plan[key].map((p) => [p[0]! - ce, p[1]! - cn]);
    const lens = ring.map((p, k) => Math.hypot(ring[(k + 1) % ring.length]![0]! - p[0]!, ring[(k + 1) % ring.length]![1]! - p[1]!));
    return { key, ce, cn, X, ring, lens, edges: cumulative(lens) };
  });
  type Museum = (typeof museums)[number];
  const mput = (m: Museum, u: number, v: number, h: number, hue: number, bright: number, mode = 0) =>
    put(m.ce + u * m.X, m.cn + v * m.X, h * m.X, hue, bright, mode, mode ? r() : 0);
  // A point on the OSM outline, optionally only on edges whose midpoint passes `keep` (u, v).
  const onOutline = (m: Museum, keep?: (u: number, v: number) => boolean): [number, number, number, number] | null => {
    for (let t = 0; t < 8; t++) {
      const k = pick(m.edges, r);
      const a = m.ring[k]!;
      const b = m.ring[(k + 1) % m.ring.length]!;
      if (keep && !keep((a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2)) continue;
      const s = r();
      return [a[0]! + (b[0]! - a[0]!) * s, a[1]! + (b[1]! - a[1]!) * s, k, s * m.lens[k]!];
    }
    return null;
  };
  const columns = (m: Museum, u0: number, u1: number, v: number, count: number, h: number, alongV = false) => {
    const c = Math.floor(r() * count);
    const t = u0 + ((u1 - u0) * c) / (count - 1) + (r() - 0.5) * 0.8;
    const top = r() < 0.15;
    mput(m, alongV ? v : t, alongV ? t : v, top ? h : r() * h, 0.1, top ? 1 : 0.7 + r() * 0.2);
  };
  const FIELD_H = 26;
  // Field Museum: the long neoclassical block, Stanley Field Hall's raised roof along it, Ionic porticos north and south.
  const fieldPoint = (m: Museum) => {
    const q = r();
    if (q < 0.38) {
      const p = onOutline(m);
      if (!p) return;
      const [u, v, k, along] = p;
      const roll = r();
      if (roll < 0.35) mput(m, u, v, FIELD_H, 0.08, 0.8);
      else if (roll < 0.45) mput(m, m.ring[k]![0]!, m.ring[k]![1]!, r() * FIELD_H, 0.08, 0.65);
      else {
        // Pilastered bays: every other one a lit window column.
        const bay = Math.floor(along / 5);
        if (bay % 2) return mput(m, u, v, FIELD_H * (0.9 + 0.1 * r()), 0.08, 0.5);
        const fl = Math.floor(r() * 3);
        mput(m, u, v, (fl + 0.3 + r() * 0.4) * (FIELD_H / 3), 0.1, hash(bay, k * 3 + fl, 9) > 0.45 ? 0.7 : 0.1);
      }
    } else if (q < 0.6) {
      const u = (r() * 2 - 1) * 80;
      const roll = r();
      if (roll < 0.4) mput(m, u, Math.sign(r() - 0.5) * 15, FIELD_H + r() * 10, 0.1, Math.floor((u + 80) / 6) % 2 ? 0.2 : 0.6);
      else if (roll < 0.7) mput(m, u, 0, FIELD_H + 16, 0.08, 0.85);
      else {
        const v = r() * 2 - 1;
        mput(m, u, v * 15, FIELD_H + 10 + 6 * (1 - Math.abs(v)), 0.08, 0.35 + r() * 0.2);
      }
    } else if (q < 0.93) {
      const side = r() < 0.5 ? -1 : 1;
      const face = side > 0 ? 62 : -66;
      const roll = r();
      if (roll < 0.6) columns(m, -24, 24, face, 8, FIELD_H - 2);
      else if (roll < 0.85) mput(m, (r() * 2 - 1) * 28, face + (r() - 0.5) * 2, FIELD_H - 2 + r() * 5, 0.1, 0.85);
      else {
        const s = Math.floor(r() * 6);
        mput(m, (r() * 2 - 1) * 30, face + side * (2 + s * 2.4), 4 - s * 0.7, 0.1, 0.35);
      }
    } else {
      for (let t = 0; t < 10; t++) {
        const u = (r() * 2 - 1) * 110;
        const v = (r() * 2 - 1) * 66;
        if (inside(m.ring, u, v)) return mput(m, u, v, FIELD_H, 0.08, 0.12 + r() * 0.1);
      }
    }
  };
  // Shedd Aquarium: octagonal galleries round a rotunda with a stepped roof and lantern, a Doric portico to the west,
  // and the Oceanarium's glass curving along the lake side.
  const octa = (rad: number, a: number) => {
    const j = Math.floor(a * 8);
    const t = a * 8 - j;
    const a0 = ((j + 0.5) * Math.PI) / 4;
    const a1 = ((j + 1.5) * Math.PI) / 4;
    return [rad * (Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * t), rad * (Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * t), j] as const;
  };
  const sheddPoint = (m: Museum) => {
    const q = r();
    if (q < 0.22) {
      const [u, v, j] = octa(46, r());
      const roll = r();
      if (u > 40) return;
      if (roll < 0.35) mput(m, u, v, 18, 0.08, 0.8);
      else mput(m, u, v, r() * 18, 0.08, (Math.floor(r() * 7) + j) % 3 ? 0.15 : 0.5);
    } else if (q < 0.34) {
      const [u, v] = octa(13, r());
      mput(m, u, v, 18 + r() * 6, 0.1, r() < 0.5 ? 0.75 : 0.3);
    } else if (q < 0.54) {
      const a = r();
      const t = r();
      const rib = r() < 0.5;
      const [u, v] = octa(13 * (1 - 0.8 * t), rib ? Math.floor(a * 8) / 8 : a);
      const top = r() < 0.06;
      mput(m, top ? u * 0.3 : u, top ? v * 0.3 : v, top ? 30 + r() * 2.5 : 24 + 6 * Math.sin(t * Math.PI * 0.5), 0.05, top ? 1 : rib ? 0.8 : 0.45);
    } else if (q < 0.72) {
      const roll = r();
      if (roll < 0.55) columns(m, -14, 14, -50, 6, 18, true);
      else if (roll < 0.85) {
        const t = r() * 2 - 1;
        mput(m, -50, t * 16, 18 + (1 - Math.abs(t)) * 7 * (r() < 0.6 ? 1 : r()), 0.1, 0.85);
      } else {
        const s = Math.floor(r() * 5);
        mput(m, -52 - s * 2.4, (r() * 2 - 1) * 18, 3 - s * 0.6, 0.1, 0.35);
      }
    } else {
      const p = onOutline(m, (u) => u > 48);
      if (!p) return;
      const [u, v] = p;
      const roll = r();
      if (roll < 0.3) mput(m, u, v, 14, 0.95, 0.85);
      else mput(m, u, v, r() * 14, 0.95, 0.3 + r() * 0.55, MODE.SHIMMER);
    }
  };
  // Adler Planetarium: the twelve-sided hall with corner piers, a stepped attic and the dome, wrapped by the glass Sky Pavilion.
  const adlerPoint = (m: Museum) => {
    const q = r();
    const dodeca = (rad: number) => {
      const a = r() * 12;
      const j = Math.floor(a);
      const t = a - j;
      const a0 = (j * Math.PI) / 6;
      const a1 = ((j + 1) * Math.PI) / 6;
      return [rad * (Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * t), rad * (Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * t), j, t] as const;
    };
    if (q < 0.3) {
      const [u, v, , t] = dodeca(24);
      const roll = r();
      if (roll < 0.3) mput(m, u, v, 16, 0.08, 0.85);
      else if (roll < 0.55) mput(m, u, v, r() * 16, 0.1, t < 0.08 || t > 0.92 ? 0.85 : 0.2);
      else mput(m, u, v, r() * 16, 0.08, 0.15);
    } else if (q < 0.42) {
      const [u, v] = dodeca(19);
      mput(m, u, v, 16 + r() * 4, 0.08, r() < 0.4 ? 0.8 : 0.3);
    } else if (q < 0.72) {
      const ring = r() < 0.45;
      const th = ring ? ((Math.floor(r() * 4) + 1) * Math.PI) / 10 : r() * (Math.PI / 2);
      const ph = ring ? r() * Math.PI * 2 : (Math.floor(r() * 12) * Math.PI) / 6;
      const R = 13.5;
      mput(m, Math.cos(ph) * Math.cos(th) * R, Math.sin(ph) * Math.cos(th) * R, 20 + Math.sin(th) * R, 0.05, r() < 0.15 ? 1 : 0.75);
    } else {
      const p = onOutline(m, (u, v) => Math.hypot(u, v) > 27);
      if (!p) return;
      const [u, v] = p;
      const roll = r();
      if (roll < 0.3) mput(m, u, v, 10, 0.95, 0.85);
      else mput(m, u, v, r() * 10, 0.95, 0.3 + r() * 0.55, MODE.SHIMMER);
    }
  };
  const museumPoint = (key: string) => {
    const m = museums.find((x) => x.key === key);
    if (!m || m.ring.length < 3) return;
    if (key === "field") fieldPoint(m);
    else if (key === "shedd") sheddPoint(m);
    else adlerPoint(m);
  };
  // Shares by size, so the long Field gets the most points.
  const musShare = cumulative([0.42, 0.33, 0.25]);
  const museumEnd = w.i + Math.floor(n * MUSEUM_SHARE);
  for (let guard = 0; w.i < museumEnd && !w.full && guard < n * 4; guard++) museumPoint(museums[pick(musShare, r)]!.key);

  // ---- river and Michigan Avenue landmarks and Soldier Field: modelled in plan metres from the OSM outlines ----
  type Ring = { p: Pt[]; lens: number[]; edges: number[] };
  const ringOf = (p: Pt[]): Ring => {
    const lens = p.map((q, k) => Math.hypot(p[(k + 1) % p.length]![0]! - q[0]!, p[(k + 1) % p.length]![1]! - q[1]!));
    return { p, lens, edges: cumulative(lens) };
  };
  // A point on the outline: [e, n, edge, metres along the edge].
  const onRing = (g: Ring): [number, number, number, number] => {
    const k = pick(g.edges, r);
    const a = g.p[k]!;
    const b = g.p[(k + 1) % g.p.length]!;
    const s = r();
    return [a[0]! + (b[0]! - a[0]!) * s, a[1]! + (b[1]! - a[1]!) * s, k, s * g.lens[k]!];
  };
  const fillRing = (g: Ring, h: number, hue: number, bright: number) => {
    const es = g.p.map((q) => q[0]!);
    const ns = g.p.map((q) => q[1]!);
    for (let t = 0; t < 12; t++) {
      const e = Math.min(...es) + r() * (Math.max(...es) - Math.min(...es));
      const nn = Math.min(...ns) + r() * (Math.max(...ns) - Math.min(...ns));
      if (inside(g.p, e, nn)) return put(e, nn, h, hue, bright);
    }
  };
  // Lit-window wall: floors of `floorM`, bays of `bayM`, a share `lit` of them warm.
  const windows = (e: number, nn: number, h0: number, h1: number, key: number, along: number, lit: number, floorM = 3.9, bayM = 5) => {
    const fl = Math.floor((h0 + r() * (h1 - h0)) / floorM);
    const l = hash(fl, Math.floor(along / bayM), key);
    if (l > 1 - lit) put(e, nn, (fl + 0.5) * floorM, 0.05 + r() * 0.06, 0.4 + l * 0.5);
    else if (r() < 0.3) put(e, nn, (fl + 0.5) * floorM, 0.85, 0.08);
  };

  // Marina City: two corncobs, 16 scalloped balconies a floor over a 19-floor parking spiral.
  const marina = plan.marina.map((p) => {
    const c = boxMid(p);
    return { c, R: (p.reduce((s, q) => s + Math.hypot(q[0]! - c[0]!, q[1]! - c[1]!), 0) / p.length) * MARINA.X };
  });
  const aptStep = (MARINA.top - 3 - MARINA.aptBase) / MARINA.floors;
  const marinaPoint = () => {
    const ti = r() < 0.5 ? 0 : 1;
    const t = marina[ti];
    if (!t) return;
    const th = r() * Math.PI * 2;
    const at = (rad: number, h: number, hue: number, bright: number) => put(t.c[0]! + Math.cos(th) * rad * t.R, t.c[1]! + Math.sin(th) * rad * t.R, h, hue, bright);
    const bay = (th * MARINA.petals) / (Math.PI * 2);
    const petal = Math.sqrt(Math.max(0, 1 - (2 * (bay % 1) - 1) ** 2));
    const q = r();
    if (q < 0.5) {
      const f = Math.floor(r() * MARINA.floors);
      at(0.72 + 0.28 * petal, MARINA.aptBase + (f + 1) * aptStep, 0.02, 0.6 + 0.25 * r());
    } else if (q < 0.56) {
      const f = Math.floor(r() * MARINA.floors);
      const l = hash(f, Math.floor(bay), ti + 40);
      if (l > 0.5) at(0.68, MARINA.aptBase + (f + 0.3 + 0.5 * r()) * aptStep, 0.05 + r() * 0.06, 0.4 + 0.5 * l);
      else if (r() < 0.3) at(0.68, MARINA.aptBase + (f + 0.5) * aptStep, 0.85, 0.08);
    } else if (q < 0.8) {
      // The ramp climbs one 2.75 m floor per turn, so its edge reads as a helix; cars park along it.
      const k = Math.floor(r() * 19);
      const h = 6 + (k + th / (Math.PI * 2)) * 2.75;
      if (r() < 0.35) at(0.8 + 0.06 * r(), h + 0.8, [0, 0.02, 0.12, 0.95][Math.floor(r() * 4)]!, 0.5 + 0.3 * r());
      else at(0.86 + 0.08 * petal, h, 0.02, 0.4 + 0.2 * r());
    } else if (q < 0.86) {
      at(0.7, MARINA.parkTop + r() * (MARINA.aptBase - MARINA.parkTop), 0.02, Math.floor(bay) === Math.round(bay) ? 0.5 : 0.12);
    } else if (q < 0.95) {
      at(r() < 0.6 ? 0.72 + 0.28 * petal : 0.5 * r(), MARINA.top - 3, 0.02, 0.8);
    } else {
      // Plinth on the river bank, round the marina at the towers' feet.
      at(1.02 + 0.08 * r(), r() * 6, 0.08, 0.35);
    }
  };

  // Wrigley Building (white terra-cotta, floodlit, clock tower over the bridge) facing Tribune Tower's buttressed crown.
  const wrigleyRings = plan.wrigley.map((p) => ringOf(grow(p, wrigleyC, WRIGLEY.X)));
  const tribuneRing = ringOf(grow(plan.tribune, TRIBUNE.c, TRIBUNE.X));
  const [cke, ckn] = [wrigleyC[0]! + (WRIGLEY.clock[0]! - wrigleyC[0]!) * WRIGLEY.X, wrigleyC[1]! + (WRIGLEY.clock[1]! - wrigleyC[1]!) * WRIGLEY.X];
  // A point on a square of half-side `half` about (e, n): [e, n, side, u in -1..1].
  const square = (e: number, nn: number, half: number): [number, number, number, number] => {
    const side = Math.floor(r() * 4);
    const u = r() * 2 - 1;
    const [de, dn] = side === 0 ? [u, -1] : side === 1 ? [1, u] : side === 2 ? [-u, 1] : [-1, -u];
    return [e + de * half, nn + dn * half, side, u];
  };
  const wrigleyPoint = () => {
    const q = r();
    const X = WRIGLEY.X;
    const half = (WRIGLEY.side / 2) * X;
    if (q < 0.3) {
      // White terra-cotta walls: floodlit piers and cornice courses between the window bays.
      const g = wrigleyRings[r() < 0.55 ? 0 : 1];
      if (!g) return;
      const [e, nn, k, along] = onRing(g);
      const roll = r();
      if (roll < 0.16) return put(e, nn, WRIGLEY.roof, 0.02, 0.95);
      if (roll < 0.28) return put(g.p[k]![0]!, g.p[k]![1]!, r() * WRIGLEY.roof, 0.02, 0.95);
      if (roll < 0.42) return put(e, nn, 16 * Math.ceil(r() * 5), 0.02, 0.85);
      if (Math.floor(along / 3.2) % 2) return put(e, nn, r() * WRIGLEY.roof, 0.02, 0.6 + 0.25 * r());
      return windows(e, nn, 0, WRIGLEY.roof, 31 + k, along, 0.3, 3.6, 3.2);
    }
    if (q < 0.36) {
      // Corner pavilions on the south building's roof, either side of the tower.
      const g = wrigleyRings[0];
      if (!g) return;
      const v = g.p[Math.floor(r() * g.p.length)]!;
      const t = r();
      return put(v[0]! + (wrigleyC[0]! - v[0]!) * 0.1, v[1]! + (wrigleyC[1]! - v[1]!) * 0.1, WRIGLEY.roof + t * 12, 0.02, t > 0.9 ? 1 : 0.8);
    }
    if (q < 0.8) {
      // Clock tower, after Seville's Giralda: a shaft, a clock stage on each side, a colonnade, an octagonal lantern, a spire.
      const roll = r();
      if (roll < 0.26) {
        const [e, nn, , u] = square(cke, ckn, half);
        const h = WRIGLEY.roof + r() * 20;
        return put(e, nn, h, 0.02, Math.abs(u) > 0.85 ? 0.95 : Math.floor(h / 4) % 2 ? 0.7 : 0.45);
      }
      if (roll < 0.46) {
        // Clock faces: a glowing rim and hands on each side.
        const side = Math.floor(r() * 4);
        const a = r() * Math.PI * 2;
        const rr = (r() < 0.7 ? 4.4 : r() < 0.5 ? 3.2 : 4.4 * r()) * X;
        const [de, dn] = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][])[side]!;
        return put(cke + de * (half + 0.5) + dn * Math.cos(a) * rr, ckn + dn * (half + 0.5) - de * Math.cos(a) * rr, 99 + Math.sin(a) * rr * 0.8, 0.12, 1);
      }
      if (roll < 0.62) {
        const [e, nn, , u] = square(cke, ckn, half * 0.78);
        const col = Math.abs(((u + 1) * 3) % 1 - 0.5) < 0.18;
        return put(e, nn, 106 + r() * 11, 0.02, col ? 0.95 : 0.3);
      }
      if (roll < 0.74) {
        const a = (Math.floor(r() * 8) + r() * 0.2) * (Math.PI / 4);
        const rr = 4.6 * X * (0.9 + 0.1 * r());
        return put(cke + Math.cos(a) * rr, ckn + Math.sin(a) * rr, 117 + r() * 8, 0.02, 0.95);
      }
      if (roll < 0.9) {
        const t = r();
        const a = r() * Math.PI * 2;
        const rr = 4.6 * X * (1 - t);
        return put(cke + Math.cos(a) * rr, ckn + Math.sin(a) * rr, 125 + t * (WRIGLEY.top - 125), 0.02, t > 0.9 ? 1 : 0.85);
      }
      const c = Math.floor(r() * 4);
      return put(cke + (c % 2 ? 1 : -1) * half, ckn + (c < 2 ? 1 : -1) * half, WRIGLEY.roof + 20 + r() * 7, 0.02, 0.9);
    }
    // Skybridges across the plaza between the two buildings, at the 3rd and 14th floors: deck, roof and posts.
    const [a, b] = [wrigleyRings[0]?.p, wrigleyRings[1]?.p];
    if (!a || !b) return;
    const n0 = Math.max(...a.map((p) => p[1]!));
    const n1 = Math.min(...b.map((p) => p[1]!));
    const h0 = r() < 0.5 ? 11 : 51;
    const s = r() < 0.5 ? -1 : 1;
    const roll = r();
    if (roll < 0.6) return put(wrigleyC[0]! + s * 4, n0 + r() * (n1 - n0), h0 + (r() < 0.5 ? 0 : 5), 0.02, 0.9);
    if (roll < 0.85) return put(wrigleyC[0]! + (r() - 0.5) * 8, n0 + r() * (n1 - n0), h0 + 5, 0.02, 0.7);
    return put(wrigleyC[0]! + s * 4, r() < 0.5 ? n0 + 0.5 : n1 - 0.5, h0 + r() * 5, 0.02, 0.9);
  };

  // Tribune Tower: piered shaft, then a crown of arched lantern, eight flying buttresses, pinnacles and a spire.
  const tribunePoint = () => {
    const half = TRIBUNE.half * TRIBUNE.X;
    const [ce, cn] = TRIBUNE.c as [number, number];
    const roll = r();
    const stage = (h: number) => (h < 72 ? 1 : h < 88 ? 0.93 : 0.86);
    if (roll < 0.28) {
      const h = r() * TRIBUNE.shaft;
      const [e, nn, , u] = square(ce, cn, half * stage(h));
      const pier = Math.abs(((u + 1) * 5) % 1 - 0.5) < 0.12 || Math.abs(u) > 0.94;
      if (pier) return put(e, nn, h, 0.08, 0.85 + 0.1 * r());
      return windows(e, nn, 0, TRIBUNE.shaft, 77, (u + 1) * half, 0.3, 3.9, 2.5);
    }
    const oct = (rad: number, a = r() * 8) => {
      const j = Math.floor(a);
      const a0 = ((j + 0.5) * Math.PI) / 4;
      const a1 = ((j + 1.5) * Math.PI) / 4;
      const t = a - j;
      return [ce + rad * (Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * t), cn + rad * (Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * t), j, t] as const;
    };
    const lr = 9.5 * TRIBUNE.X;
    if (roll < 0.34) {
      // Corner turrets at the shaft's top, where the buttresses land.
      const c = Math.floor(r() * 4);
      const k = half * 0.86 * 0.9;
      return put(ce + (c % 2 ? 1 : -1) * k, cn + (c < 2 ? 1 : -1) * k, TRIBUNE.shaft - 4 + r() * 16, 0.08, 0.95);
    }
    if (roll < 0.56) {
      // Lantern: three pointed arches a face, outlined, with lit glass behind.
      const [e, nn, j, t] = oct(lr);
      const bay = Math.floor(t * 3);
      const x = ((t * 3) % 1) * 2 - 1;
      if (r() < 0.2) return put(e, nn, TRIBUNE.shaft + r() * 24, 0.08, 0.9);
      const top = TRIBUNE.shaft + 5 + 14 * (1 - Math.abs(x) ** 1.6);
      const edge = r() < 0.55;
      const hh = edge ? top : TRIBUNE.shaft + 2 + r() * (top - TRIBUNE.shaft - 2);
      return put(e, nn, hh, edge ? 0.08 : 0.07, edge ? 0.95 : 0.4 + 0.4 * hash(j, bay, 5));
    }
    if (roll < 0.78) {
      // Buttress: arcs from the shaft's corners and side centres in to the lantern, bowed outward.
      const j = Math.floor(r() * 8);
      const ang = (j * Math.PI) / 4 + Math.PI / 4;
      const t = r();
      const r0 = half * 0.86 * (j % 2 ? 1 : Math.SQRT2) * 0.95;
      const rad = r0 + (lr - r0) * Math.sin((t * Math.PI) / 2);
      return put(ce + Math.cos(ang) * rad, cn + Math.sin(ang) * rad, TRIBUNE.shaft - 2 + t * 20 + 3 * Math.sin(t * Math.PI), 0.08, 0.95);
    }
    if (roll < 0.9) {
      const j = Math.floor(r() * 8);
      const ang = ((j + 0.5) * Math.PI) / 4;
      const t = r();
      const rad = lr * (1 - 0.7 * t);
      return put(ce + Math.cos(ang) * rad, cn + Math.sin(ang) * rad, TRIBUNE.shaft + 22 + t * 14, 0.08, t > 0.85 ? 1 : 0.9);
    }
    if (roll < 0.95) {
      const [e, nn] = oct(lr * 0.85);
      return put(e, nn, TRIBUNE.shaft + 24, 0.08, 0.95);
    }
    return put(ce, cn, TRIBUNE.shaft + 20 + r() * (TRIBUNE.top - TRIBUNE.shaft - 20), 0.08, 1);
  };
  // Tribune's low annex behind the tower.
  const tribuneAnnex = () => {
    const [e, nn, k, along] = onRing(tribuneRing);
    if (Math.abs(e - TRIBUNE.c[0]!) < TRIBUNE.half * TRIBUNE.X && Math.abs(nn - TRIBUNE.c[1]!) < TRIBUNE.half * TRIBUNE.X) return;
    if (r() < 0.3) return put(e, nn, TRIBUNE.annex, 0.08, 0.7);
    windows(e, nn, 0, TRIBUNE.annex, 90 + k, along, 0.4);
  };

  // Lake Point Tower: a 70-floor trefoil of bronze glass, each wing curving out of a triangular core, on a park podium.
  const lakeR = (th: number) => (LAKE.r0 + LAKE.r1 * (0.5 + 0.5 * Math.cos(3 * (th - LAKE.lobe))) ** 1.3) * LAKE.X;
  const lakePointPoint = () => {
    const [ce, cn] = LAKE.c as [number, number];
    const FL = (LAKE.top - LAKE.podium) / LAKE.floors;
    const q = r();
    let th = r() * Math.PI * 2;
    // Vertical creases down each lobe tip and each notch, so the three wings read from the side.
    if (q < 0.18) th = LAKE.lobe + (q < 0.1 ? 0 : Math.PI / 3) + Math.floor(r() * 3) * ((Math.PI * 2) / 3) + (r() - 0.5) * 0.1;
    const R = lakeR(th);
    const at = (rad: number, h: number, hue: number, bright: number) => put(ce + Math.cos(th) * rad, cn + Math.sin(th) * rad, h, hue, bright);
    if (q < 0.18) return at(R, LAKE.podium + r() * (LAKE.top - LAKE.podium), 0.04, q < 0.1 ? 0.7 : 0.5);
    if (q < 0.66) {
      const fl = Math.floor(r() * LAKE.floors);
      const l = hash(fl, Math.floor((th * R) / 4.5), 91);
      if (r() < 0.2) return at(R, LAKE.podium + fl * FL, 0.04, 0.4 + 0.2 * r());
      if (l > 0.8) return at(R, LAKE.podium + (fl + 0.5) * FL, 0.05 + 0.06 * r(), 0.5 + 0.4 * l);
      return at(R, LAKE.podium + (fl + r()) * FL, 0.85, 0.16 + 0.1 * r());
    }
    if (q < 0.72) return r() < 0.5 ? at(R, LAKE.top, 0.04, 0.9) : at(R * Math.sqrt(r()), LAKE.top, 0.04, 0.55);
    if (q < 0.8) return at(LAKE.pod, r() * LAKE.podium, 0.04, r() < 0.3 ? 0.65 : 0.3);
    const rad = R + 4 + r() * (LAKE.pod - R - 4);
    if (rad > LAKE.pod) return;
    if (r() < 0.25) return put(ce + Math.cos(th) * rad, cn + Math.sin(th) * rad, LAKE.podium + r() * 5, 0, 0.8, MODE.TINT, 0, 0.2, 0.6, 0.25);
    return put(ce + Math.cos(th) * rad, cn + Math.sin(th) * rad, LAKE.podium, 0, 0.7 + 0.15 * r(), MODE.TINT, 0, 0.35, 0.8, 0.35);
  };

  // Merchandise Mart, a block two hundred metres long with its central tower over the river, and Wolf Point at the fork.
  const martRing = ringOf(plan.mart);
  const wolf = plan.wolfPoint.map(ringOf);
  const forkPaths = plan.river.map((path, ri) => ({ path, half: ri === 0 ? 30 : 22 }));
  const martPoint = () => {
    const q = r();
    if (q < 0.42) {
      const [e, nn, k, along] = onRing(martRing);
      const roll = r();
      if (roll < 0.2) return put(e, nn, MART.roof, 0.08, 0.8);
      if (roll < 0.28) return put(martRing.p[k]![0]!, martRing.p[k]![1]!, r() * (MART.roof + 6), 0.08, 0.85);
      if (along % 6 < 1.3) return put(e, nn, r() * MART.roof, 0.08, 0.5 + 0.15 * r());
      return windows(e, nn, 0, MART.roof, 60 + k, along, 0.3, 4.2, 6);
    }
    if (q < 0.5) return fillRing(martRing, MART.roof, 0.08, 0.12 + 0.08 * r());
    if (q < 0.62) {
      const [te, tn] = MART.tower as [number, number];
      const [he, hn] = MART.half as [number, number];
      const side = Math.floor(r() * 4);
      const u = r() * 2 - 1;
      const [e, nn] = side === 0 ? [te + u * he, tn - hn] : side === 1 ? [te + he, tn + u * hn] : side === 2 ? [te + u * he, tn + hn] : [te - he, tn + u * hn];
      const roll = r();
      if (roll < 0.25) return put(e, nn, MART.top, 0.08, 0.9);
      if (Math.abs(u) > 0.92 || (u * 6) % 1 < 0.15) return put(e, nn, MART.roof + r() * (MART.top - MART.roof), 0.08, 0.7);
      return windows(e, nn, MART.roof, MART.top, 66 + side, u * 20, 0.35, 4.2, 4);
    }
    if (q < 0.83) {
      const i = r() < 0.55 ? 0 : 1;
      const g = wolf[i];
      if (!g) return;
      const H = WOLF_H[i]!;
      const [e, nn, k, along] = onRing(g);
      const roll = r();
      if (roll < 0.15) return put(e, nn, H, 0.95, 0.85);
      if (roll < 0.25) return put(g.p[k]![0]!, g.p[k]![1]!, r() * H, 0.95, 0.75);
      return windows(e, nn, 0, H, 70 + i * 9 + k, along, 0.4, 3.4, 4);
    }
    // The fork: bright riverwalk edges along all three arms near Wolf Point.
    const { path, half } = forkPaths[Math.floor(r() * 3)]!;
    for (let t = 0; t < 8; t++) {
      const i = Math.floor(r() * (path.length - 1));
      const a = path[i]!;
      const b = path[i + 1]!;
      const s = r();
      const e = a[0]! + (b[0]! - a[0]!) * s;
      const nn = a[1]! + (b[1]! - a[1]!) * s;
      if (Math.hypot(e - RIVER_FORK[0], nn - RIVER_FORK[1]) > 260) continue;
      const len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
      const side = r() < 0.5 ? -1 : 1;
      const off = half * (0.9 + 0.1 * r()) * side;
      const water = r() < 0.35;
      return put(e - ((b[1]! - a[1]!) / len) * (water ? off * r() : off), nn + ((b[0]! - a[0]!) / len) * (water ? off * r() : off), water ? 0 : 1, water ? 0.97 : 0.9, water ? 0.3 + 0.2 * r() : 0.7, water ? MODE.SHIMMER : 0, r());
    }
  };

  // Art Institute: the Beaux-Arts Michigan Avenue front (arched entrance, columns, attic and pediment), the steps and the two bronze lions.
  // Drawn in seen metres: heights are divided by the city's vertical stretch so arches stay round and the lions crouch.
  const artRing = ringOf(plan.art);
  const adn = ART.door[1]!;
  const SEEN = VM / WM;
  /** s = metres north of the door, v = seen height, w = metres west of the wings' face. */
  const front = (s: number, v: number, w: number, hue: number, bright: number) => put(ART.face - w, adn + s, v / SEEN, hue, bright);
  const ell = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): [number, number, number] => {
    const th = Math.acos(1 - 2 * r());
    const ph = r() * Math.PI * 2;
    return [cx + rx * Math.sin(th) * Math.cos(ph), cy + ry * Math.sin(th) * Math.sin(ph), cz + rz * Math.cos(th)];
  };
  const lionPoint = (li: number) => {
    const [le, ln] = ART.lions[li] as [number, number];
    const X = ART.LX;
    const top = ART.plinth;
    const q = r();
    if (q < 0.16) {
      // Pedestal: a dressed block with a bright cap and base moulding.
      const face = r();
      const [hf, hl] = [1.9 * X * 0.5, 0.75 * X * 0.6];
      const v = r() * top;
      const band = v > top - 0.6 || v < 0.6;
      if (face < 0.55) return put(le - hf, ln + (r() * 2 - 1) * hl, v / SEEN, 0.08, band ? 0.75 : 0.3);
      if (face < 0.8) return put(le + (r() * 2 - 1) * hf, ln + (r() < 0.5 ? -hl : hl), v / SEEN, 0.08, band ? 0.65 : 0.22);
      return put(le + (r() * 2 - 1) * hf, ln + (r() * 2 - 1) * hl, top / SEEN, 0.08, 0.5);
    }
    // Lion in its own frame: f forward (west, toward the avenue), l north, u up, metres before enlarging.
    const at = ([f, l, u]: [number, number, number], bright: number) => put(le - f * X, ln + l * X, (top + u * X) / SEEN, 0.9, bright);
    if (q < 0.36) return at(ell(1.0, 0, 1.72, 0.42, 0.66, 0.68), 0.55 + 0.25 * r()); // mane ruff
    if (q < 0.46) return at(ell(1.34, 0, 1.78, 0.3, 0.3, 0.3), 0.7); // face
    if (q < 0.5) return at(ell(1.6, 0, 1.66, 0.16, 0.17, 0.14), 0.85); // muzzle
    if (q < 0.52) return at(ell(1.18, r() < 0.5 ? -0.2 : 0.2, 2.1, 0.07, 0.07, 0.08), 0.8); // ears
    if (q < 0.7) return at(ell(-0.05, 0, 1.28, 1.05, 0.38, 0.36), 0.4 + 0.2 * r()); // back and belly
    if (q < 0.78) return at(ell(-0.8, 0, 1.2, 0.42, 0.4, 0.46), 0.45); // haunches
    if (q < 0.93) {
      // Legs planted square, front pair a little forward, with paws.
      const k = Math.floor(r() * 4);
      const [lf, ll] = [k < 2 ? 0.85 : -0.85, k % 2 ? 0.24 : -0.24];
      if (r() < 0.2) return at(ell(lf + 0.12, ll, 0.06, 0.2, 0.12, 0.07), 0.75);
      const a = r() * Math.PI * 2;
      return at([lf + Math.cos(a) * 0.13, ll + Math.sin(a) * 0.13, r() * (k < 2 ? 1.35 : 1.0)], 0.5);
    }
    // Tail: drops from the rump and curls up at the tip.
    const t = r();
    return at([-1.12 - 0.4 * t, 0.12 * Math.sin(t * 2.4), 1.35 - 1.1 * t + 0.45 * t ** 4], 0.6);
  };
  const facadePoint = () => {
    const F = ART.front;
    const q = r();
    const s = (r() * 2 - 1) * F.half;
    const inCentre = Math.abs(s) < F.centre;
    const w = inCentre ? F.project : 0;
    if (q < 0.14) {
      // Entablature and cornice right across, crisp and bright, with a deeper lip.
      const v = F.cornice + r() * 3;
      return front(s, v, w + (v > F.cornice + 2 ? 1.2 : 0.3), 0.08, 0.9);
    }
    if (q < 0.2) {
      // Rusticated base: courses as faint horizontal lines.
      const v = Math.floor(r() * 5) * 1;
      return front(s, v + 0.05, w + 0.2, 0.08, 0.35 + 0.15 * r());
    }
    if (q < 0.38) {
      // Three arched entrances in the centre pavilion, lit warm from inside.
      const k = Math.floor(r() * 3) - 1;
      const c = k * F.archGap;
      const rad = F.archW / 2;
      const roll = r();
      if (roll < 0.55) {
        // Outline: the jambs, then the half-round head with its keystone.
        const p = r() * (2 * F.spring + Math.PI * rad);
        if (p < 2 * F.spring) return front(c + (p < F.spring ? -rad : rad), p % F.spring, w + 0.4, 0.08, 0.95);
        const a = (p - 2 * F.spring) / rad;
        return front(c + Math.cos(a) * rad, F.spring + Math.sin(a) * rad, w + 0.4, 0.08, 0.95);
      }
      if (roll < 0.6) return front(c + (r() - 0.5) * 0.8, F.spring + rad + r() * 1.2, w + 0.5, 0.08, 1);
      const x = (r() * 2 - 1) * rad;
      const vmax = F.spring + Math.sqrt(rad * rad - x * x);
      return front(c + x, r() * vmax, w + 2.5, 0.05, 0.35 + 0.25 * r());
    }
    if (q < 0.54) {
      // Columns: paired engaged shafts framing the arches, base to entablature, capitals brighter.
      const pos = F.cols[Math.floor(r() * F.cols.length)]!;
      const a = r() * Math.PI;
      const v = 4 + r() * (F.cornice - 4);
      const cap = v > F.cornice - 1.5;
      const rr = cap ? 0.95 : 0.7;
      return front(pos + Math.cos(a) * rr, v, w + 0.3 + Math.sin(a) * rr, 0.08, cap ? 0.95 : 0.7);
    }
    if (q < 0.68) {
      // Attic over the pavilion, then the low pediment with its raking cornices.
      const roll = r();
      const C = F.centre;
      if (roll < 0.35) return front((r() * 2 - 1) * C, F.cornice + 3 + r() * F.attic, w + 0.2, 0.08, 0.3 + 0.2 * r());
      if (roll < 0.5) return front((r() * 2 - 1) * C, F.cornice + 3 + F.attic, w + 0.5, 0.08, 0.9);
      const x = (r() * 2 - 1) * C;
      const peak = F.cornice + 3 + F.attic + F.pediment * (1 - Math.abs(x) / C);
      if (roll < 0.85) return front(x, peak, w + 0.5, 0.08, 0.95);
      return front(x, F.cornice + 3 + F.attic + r() * (peak - F.cornice - 3 - F.attic), w + 0.2, 0.08, 0.25);
    }
    if (q < 0.86) {
      // Wings: tall arched windows between pilasters on the gallery storey, square ones below.
      const bay = Math.round(s / F.bay);
      const sx = s - bay * F.bay;
      if (inCentre) return;
      if (Math.abs(sx) > F.bay / 2 - 0.4) return front(s, 4 + r() * (F.cornice - 4), 0.3, 0.08, 0.6);
      const half = F.bay * 0.22;
      const roll = r();
      if (roll < 0.5) {
        const p = r() * (2 * 6 + Math.PI * half);
        if (p < 12) return front(sx < 0 ? bay * F.bay - half : bay * F.bay + half, 15 + (p % 6), 0, 0.08, 0.7);
        const a = (p - 12) / half;
        return front(bay * F.bay + Math.cos(a) * half, 21 + Math.sin(a) * half, 0, 0.08, 0.7);
      }
      if (roll < 0.75) return front(bay * F.bay + (r() * 2 - 1) * half, 15 + r() * (6 + half), 0.8, 0.05, hash(bay, 7, 3) > 0.35 ? 0.4 : 0.12);
      // Ground-storey windows and the sill band between the storeys.
      if (roll < 0.87) return front(s, 13.5 + r() * 0.6, 0.3, 0.08, 0.6);
      return front(bay * F.bay + (r() * 2 - 1) * half * 0.8, 6 + r() * 4, 0.6, 0.05, hash(bay, 9, 4) > 0.5 ? 0.35 : 0.1);
    }
    // Balustrade on the wings above the cornice.
    if (inCentre) return;
    const v = r() * 2.2;
    const post = Math.abs(s % 1.2) < 0.18;
    return front(s, F.cornice + 3 + v, 0.3, 0.08, post || v > 2 ? 0.75 : 0.15);
  };
  const artPoint = () => {
    const q = r();
    if (q < 0.32) return lionPoint(r() < 0.5 ? 0 : 1);
    if (q < 0.82) return facadePoint();
    if (q < 0.9) {
      // The wide steps down to the sidewalk between the lions: bright nosings, faint treads.
      const k = Math.floor(r() * ART.steps);
      const s = (r() * 2 - 1) * 14;
      const edge = r() < 0.65;
      const e = ART.face - ART.front.project - k * 1.6 - (edge ? 1.6 : r() * 1.6);
      return put(e, adn + s, (ART.steps - k) * 0.55 / SEEN, 0.08, edge ? 0.7 : 0.2);
    }
    // Galleries behind: outline only, kept low so the front carries the read.
    const [e, nn, k] = onRing(artRing);
    if (e < ART.face + 4) return;
    const H = 18;
    const roll = r();
    if (roll < 0.45) return put(e, nn, H, 0.08, 0.5);
    if (roll < 0.6) return put(artRing.p[k]![0]!, artRing.p[k]![1]!, r() * H, 0.08, 0.45);
    put(e, nn, r() * H, 0.08, 0.12);
  };

  // Soldier Field: the old walls' Doric colonnades east and west, the steel-and-glass bowl rising inside and over them,
  // open ends past the colonnades, and the turf with its lines. Seen metres, like the Art Institute.
  const SF = SOLDIER;
  const [sfc, sfs] = [Math.cos(SF.lean), Math.sin(SF.lean)];
  const sf = (u: number, v: number, h: number, hue: number, bright: number, mode = 0, ax = 0, ay = 0, az = 0) =>
    put(SF.c[0]! + u * sfc - v * sfs, SF.c[1]! + u * sfs + v * sfc, h / SEEN, hue, bright, mode, mode === MODE.SHIMMER ? r() : 0, ax, ay, az);
  const tint = (u: number, v: number, h: number, rgb: [number, number, number], bright: number) => sf(u, v, h, 0, bright, MODE.TINT, ...rgb);
  // Bowl tiers: f = 0 at the field's edge, 1 at the rim; a is the angle round the stadium-shaped plan (0 = east, pi/2 = north).
  const bowlAt = (f: number, a: number, out = 0): [number, number] => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const A = SF.bowl.field[0]! + (SF.bowl.rim[0]! - SF.bowl.field[0]!) * f + out;
    const B = SF.bowl.field[1]! + (SF.bowl.rim[1]! - SF.bowl.field[1]!) * f + out * 0.4;
    return [A * Math.sign(c) * Math.abs(c) ** 0.4, SF.bowl.v + B * Math.sign(s) * Math.abs(s) ** 0.4];
  };
  // Rim height: tall sides (the east highest), the south end a little lower, the north end low and open.
  const rimH = (a: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const side = c > 0 ? SF.bowl.h.e : SF.bowl.h.w;
    const end = s > 0 ? SF.bowl.h.n : SF.bowl.h.s;
    const k = Math.min(1, Math.abs(c) * 1.25);
    return end + (side - end) * smooth(k);
  };
  const WHITE: [number, number, number] = [0.95, 0.95, 0.9];
  const colonnadePoint = () => {
    const C = SF.col;
    const sg = r() < 0.5 ? -1 : 1;
    const q = r();
    const v = (r() * 2 - 1) * C.half;
    const inEnd = Math.abs(v) > C.half - C.end;
    if (q < 0.45 && !inEnd) {
      // Paired Doric columns, two rows deep, every bay.
      const k = Math.round(v / C.bay);
      const u = sg * (C.u - (r() < 0.55 ? 0 : C.depth)) + (r() - 0.5) * 0.6;
      const h = C.wall + r() * (C.cap - C.wall);
      return sf(u, k * C.bay + (r() - 0.5) * 0.6, h, 0.08, 0.6 + 0.3 * r());
    }
    if (q < 0.65) {
      // Entablature and stylobate: crisp horizontal lines along both faces.
      const lv = [C.wall, C.cap, C.cap + 1.5, C.top][Math.floor(r() * 4)]!;
      return sf(sg * (C.u + 1.5 - (r() < 0.5 ? 0 : C.depth + 3)), v, lv, 0.08, lv === C.wall ? 0.75 : 0.95);
    }
    if (q < 0.8) {
      // The old stadium wall below, plain stone with a pilaster every other bay.
      const pil = Math.abs(v / (C.bay * 2) - Math.round(v / (C.bay * 2))) < 0.08;
      return sf(sg * (C.u + 1.5), v, r() * C.wall, 0.08, pil ? 0.45 : 0.15);
    }
    // Solid end pavilions closing each colonnade.
    const vs = Math.sign(v || 1) * (C.half - r() * C.end);
    const u = sg * (C.u + 1.5 - r() * (C.depth + 3));
    const edge = r() < 0.35;
    if (edge) return sf(sg * (C.u + 1.5 - (r() < 0.5 ? 0 : C.depth + 3)), Math.sign(v || 1) * (C.half - (r() < 0.5 ? 0 : C.end)), r() * (C.top + 2), 0.08, 0.85);
    sf(r() < 0.5 ? sg * (C.u + 1.5) : u, vs, r() < 0.3 ? C.top + 2 : r() * (C.top + 2), 0.08, 0.4);
  };
  const bowlPoint = () => {
    const a = r() * Math.PI * 2;
    const H = rimH(a);
    const c = Math.cos(a);
    const over = (c > 0 ? SF.bowl.over.e : SF.bowl.over.w) * Math.abs(c) ** 2;
    const q = r();
    if (q < 0.3) {
      // Rim: a bright double edge, the steel lip and the glass top band below it.
      const [u, v] = bowlAt(1, a, over);
      return sf(u, v, r() < 0.6 ? H : H - 3, 0.95, 0.95);
    }
    // Facade: flares out over the colonnades on the sides, falls straight to the ground at the ends.
    const base = Math.abs(c) > 0.6 ? SF.col.top - 2 : 0;
    const t = r();
    const h = base + (H - base) * t;
    const [u, v] = bowlAt(1, a, over * t * t);
    const band = (h % 4.5) < 0.6;
    const mull = Math.abs(Math.sin(a * 60)) < 0.12;
    if (band || mull) return sf(u, v, h, 0.95, 0.55 + 0.2 * r());
    sf(u, v, h, 0.95, 0.25 + 0.3 * r(), MODE.SHIMMER);
  };
  const standsPoint = () => {
    const a = r() * Math.PI * 2;
    const H = rimH(a);
    // Two decks split by a lit club-level fascia; radial aisles cut the rows into sections.
    if (r() < 0.18) {
      const [u, v] = bowlAt(0.5, a);
      const lit = hash(Math.floor(a * 40), 1, 5) > 0.4;
      return sf(u, v, 2 + (H - 2) * 0.5 + r() * 2.5, 0.1, lit ? 0.85 : 0.3);
    }
    if (Math.abs(((a * 28) / (Math.PI * 2)) % 1 - 0.5) > 0.46) return;
    const row = Math.floor(r() * 16);
    const f = (row + 0.5) / 16;
    const [u, v] = bowlAt(f, a);
    sf(u, v, 2 + (H - 2) * f, 0.9, 0.3 + 0.25 * f);
  };
  const turfPoint = () => {
    const v0 = SF.bowl.v;
    const q = r();
    if (q < 0.45) {
      // Turf to the stands, end zones darker, a few broad mowing stripes.
      const u = (r() * 2 - 1) * SF.bowl.field[0]!;
      const v = (r() * 2 - 1) * SF.bowl.field[1]!;
      if (Math.abs(v) > 45.7 && Math.abs(v) < 54.9 && Math.abs(u) < 24.4) return tint(u, v0 + v, 0.3, [0.15, 0.22, 0.75], 0.6);
      return tint(u, v0 + v, 0.3, [0.22, 0.85, 0.3], Math.floor(v / 9.144 + 10) % 2 ? 0.45 : 0.6);
    }
    if (q < 0.9) {
      // White lines: sidelines, end lines, goal lines and every five yards, the tens brighter.
      const roll = r();
      if (roll < 0.3) return tint((r() < 0.5 ? -1 : 1) * 24.4, v0 + (r() * 2 - 1) * 54.9, 0.4, WHITE, 0.95);
      if (roll < 0.42) return tint((r() * 2 - 1) * 24.4, v0 + (r() < 0.5 ? -1 : 1) * 54.9, 0.4, WHITE, 0.95);
      const k = Math.floor(r() * 21) - 10;
      return tint((r() * 2 - 1) * 24.4, v0 + k * 4.572, 0.4, WHITE, k % 2 ? 0.6 : 0.95);
    }
    // The orange wishbone C at midfield, open toward the east sideline.
    const th = 0.7 + r() * (Math.PI * 2 - 1.4);
    const rad = 4.2 + r() * 1.6;
    tint(Math.cos(th) * rad, v0 + Math.sin(th) * rad * 1.15, 0.45, [0.95, 0.38, 0.05], 0.9);
  };
  const boardPoint = () => {
    // Video boards over each end zone, facing the field.
    const north = r() < 0.5;
    const [u0, v] = bowlAt(1, north ? Math.PI / 2 : -Math.PI / 2);
    const h0 = north ? SF.bowl.h.n + 1 : SF.bowl.h.s + 1;
    const [bw, bh] = [16, 11];
    const u = u0 + (r() * 2 - 1) * bw;
    const h = h0 + r() * bh;
    const frame = r() < 0.3;
    if (frame) return sf(r() < 0.5 ? u0 + (r() < 0.5 ? -bw : bw) : u, v, r() < 0.5 ? h : h0 + (r() < 0.5 ? 0 : bh), 0.95, 0.9);
    sf(u, v, h, 0.1, 0.2 + 0.6 * hash(Math.floor(u / 2), Math.floor(h / 2), north ? 3 : 4));
  };
  const soldierPoint = () => {
    const q = r();
    if (q < 0.3) colonnadePoint();
    else if (q < 0.56) bowlPoint();
    else if (q < 0.76) standsPoint();
    else if (q < 0.96) turfPoint();
    else boardPoint();
  };

  const poiPoint = (key: string) => {
    if (key === "marina") marinaPoint();
    else if (key === "wrigley") wrigleyPoint();
    else if (key === "tribune") (r() < 0.12 ? tribuneAnnex : tribunePoint)();
    else if (key === "lakepoint") lakePointPoint();
    else if (key === "mart") martPoint();
    else if (key === "art") artPoint();
    else if (key === "soldier") soldierPoint();
  };
  for (const [key, share] of Object.entries(POI_SHARE)) {
    const end = w.i + Math.floor(n * share);
    for (let guard = 0; w.i < end && !w.full && guard < n; guard++) poiPoint(key);
  }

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
  for (const nn of GRID_EW) {
    if (nn <= CAR_MAX_N) street(WEST_LOOP.e - 20, nn, 1, 0, 2900, (e, n2) => !onWater(e, n2) && westOk(e, n2) && !(e > 740 && n2 < -1640) && !inPoi(e, n2));
  }
  for (const e of LOOP_NS) {
    if (e <= 920) street(e, GRID_S, 0, 1, 2000 - GRID_S, (ee, n2) => n2 <= CAR_MAX_N && !onWater(ee, n2) && westOk(ee, n2) && !parkland(ee, n2) && !inPoi(ee, n2));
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

  // ---- the elevated L: dotted girders on bents down to the street, lit platforms, and timetabled trains ----
  {
    const structEnd = w.i + Math.floor(n * L_SHARE.structure);
    const lens = L_TRACKS.map((p) => arcs(p).at(-1)!);
    // Per step: a dot on each girder, and every third step a bent of three dots a side (so four dots a step).
    const step = (4 * lens.reduce((a, b) => a + b, 0) + L_STATIONS.length * 4 * L_PLATFORM) / Math.max(1, structEnd - w.i);
    L_TRACKS.forEach((path, ti) => {
      const at = arcs(path);
      for (let k = 0, s = step / 2; s < lens[ti]! && w.i < structEnd; k++, s += step) {
        const [e, nn, de, dn] = pathAt(path, at, s);
        for (const side of [-1, 1]) {
          const [ge, gn] = [e + dn * side * L_GIRDER, nn - de * side * L_GIRDER];
          put(ge, gn, L_RUN.deck, 0, 1, MODE.TINT, 0, ...L_STEEL);
          if (k % 3 === 0 && !onWater(ge, gn)) for (const h of [1.5, 3, 4.5]) put(ge, gn, h, 0, 0.7, MODE.TINT, 0, ...L_STEEL);
        }
      }
    });
    for (const [se, sn] of L_STATIONS as [number, number][]) {
      let best: [number, number] = [0, 1];
      let bd = Infinity;
      for (const path of L_TRACKS) {
        for (let i = 0; i + 1 < path.length; i++) {
          const d = polyDist([path[i]!, path[i + 1]!], se, sn);
          const len = Math.hypot(path[i + 1]![0]! - path[i]![0]!, path[i + 1]![1]! - path[i]![1]!) || 1;
          if (d < bd) [bd, best] = [d, [(path[i + 1]![0]! - path[i]![0]!) / len, (path[i + 1]![1]! - path[i]![1]!) / len]];
        }
      }
      const [de, dn] = best;
      for (let s = -L_PLATFORM; s <= L_PLATFORM && w.i < structEnd; s += step) {
        for (const side of [-1, 1]) put(se + de * s + dn * side * (L_GIRDER + 1.2), sn + dn * s - de * side * (L_GIRDER + 1.2), L_RUN.deck + 1, 0.05, 0.8);
      }
    }
    while (w.i < structEnd && !w.full) {
      const ti = Math.floor(r() * L_TRACKS.length);
      const [e, nn] = pathAt(L_TRACKS[ti]!, arcs(L_TRACKS[ti]!), r() * lens[ti]!);
      put(e, nn, L_RUN.deck, 0, 0.5, MODE.TINT, 0, ...L_STEEL);
    }
    // Trains: each dot keeps its service, train phase and place behind the head; the shader runs the timetable.
    const trainEnd = w.i + Math.floor(n * L_SHARE.trains);
    const cars = L_SERVICES.reduce((a, sv) => a + sv.cars * sv.trains, 0);
    const per = Math.max(2, Math.floor((trainEnd - w.i) / cars));
    L_SERVICES.forEach((sv, si) => {
      const tt = timetable(sv);
      const at = arcs(sv.path);
      for (let j = 0; j < sv.trains; j++) {
        const phase = (j + hash(si, j, 11)) / sv.trains;
        const head = headAt(tt, phase * tt.period);
        for (let c = 0; c < sv.cars; c++) {
          for (let d = 0; d < per; d++) {
            const xi = c * L_RUN.pitch + 0.4 + ((d + 0.5) / per) * (L_RUN.car - 0.8);
            const kind = c === 0 && d === 0 ? 0.625 : c === sv.cars - 1 && d === per - 1 ? 0.875 : d % 2 ? 0.375 : 0.125;
            const [e, nn] = pathAt(sv.path, at, Math.max(0, Math.min(tt.length, head - xi)));
            put(e, nn, L_RUN.deck + 2.2, 0.1, 1, MODE.TRAIN, kind, si, phase, xi);
          }
        }
      }
    });
  }

  // ---- park cover, the Lakefront Trail and its cyclists (chicago-green.ts) ----
  // Park cover counts as filler, so landmark detail variants still find donors.
  const rest = w.i;
  buildGreen({
    n, r, w, put, shoreE, hash,
    blocked: (e, nn) => onWater(e, nn) || inPoi(e, nn) || occupied.some(([oe, on, orad]) => Math.hypot(e - oe, nn - on) < orad),
  });

  // ---- everything else by weight ----
  while (!w.full) prims[pick(cdf, r)]!.sample();

  // ---- detail variant: far filler points re-sample the route's landmarks; every other index stays put, so the morph only moves those ----
  if (ctx.full) {
    const city = w;
    const all = new Writer(nAll);
    all.pos.set(city.pos.subarray(0, city.i * 4));
    all.aux.set(city.aux.subarray(0, city.i * 4));
    all.i = city.i;
    r = mulberry((ctx.seed ?? 0) * 31 + 7);
    for (const lm of FLIGHT.landmarks) {
      w = new Writer(Math.min(fullPer, all.n - all.i));
      const tp = towerPrims[["willis", "hancock", "trump"].indexOf(lm.key)];
      const tw = tp ? cumulative(tp.map((p) => p.weight)) : [];
      for (let guard = 0; !w.full && guard < w.n * 8; guard++) {
        if (lm.key === "fountain") fountainPoint(w.i);
        else if (lm.key === "park") parkPoint();
        else if (lm.key === "wheel") pierPoint();
        else if (lm.key in MUSEUM_PLAN) museumPoint(lm.key);
        else if (lm.key in POI_SHARE) poiPoint(lm.key);
        else if (tp) tp[pick(tw, r)]!.sample();
      }
      all.pos.set(w.pos.subarray(0, w.i * 4), all.i * 4);
      all.aux.set(w.aux.subarray(0, w.i * 4), all.i * 4);
      all.i += w.i;
    }
    // Any shortfall (a sampler that rejects too often) goes back to the city's own mix.
    w = all;
    while (!w.full) prims[pick(cdf, r)]!.sample();
    return w.finish();
  }
  const lms = (ctx.detail ?? []).map((d) => FLIGHT.landmarks[d - 1]).filter((l) => !!l);
  if (lms.length) {
    const city = w;
    r = mulberry((ctx.seed ?? 0) * 31 + ctx.detail!.reduce((a, d) => a * 17 + d, 0));
    const far = (DETAIL_FAR_M * WM) ** 2;
    const donors: number[] = [];
    for (let i = rest; i < n; i++) {
      const o = i * 4;
      if (lms.every((lm) => (city.pos[o]! - lm.at[0]) ** 2 + (city.pos[o + 2]! - lm.at[2]) ** 2 > far)) donors.push(i);
    }
    for (let i = donors.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [donors[i], donors[j]] = [donors[j]!, donors[i]!];
    }
    let used = 0;
    const per = Math.floor(Math.min(n * DETAIL_SHARE, (donors.length * DETAIL_DONOR_CAP) / lms.length));
    for (const lm of lms) {
      w = new Writer(Math.min(donors.length - used, per));
      const tp = towerPrims[["willis", "hancock", "trump"].indexOf(lm.key)];
      const tw = tp ? cumulative(tp.map((p) => p.weight)) : [];
      for (let guard = 0; !w.full && guard < w.n * 8; guard++) {
        if (lm.key === "fountain") fountainPoint(w.i);
        else if (lm.key === "park") parkPoint();
        else if (lm.key === "wheel") pierPoint();
        else if (lm.key in MUSEUM_PLAN) museumPoint(lm.key);
        else if (lm.key in POI_SHARE) poiPoint(lm.key);
        else if (tp) tp[pick(tw, r)]!.sample();
      }
      for (let k = 0; k < w.i; k++) {
        city.pos.set(w.pos.subarray(k * 4, k * 4 + 4), donors[used + k]! * 4);
        city.aux.set(w.aux.subarray(k * 4, k * 4 + 4), donors[used + k]! * 4);
      }
      used += w.i;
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
/** Midpoint of Navy Pier's length and breadth (plan e, n), over Festival Hall. */
const PIER_MID = [1960, 1085] as const;
const LANDMARK_PLAN = { willis: TOWER_PLAN[0]!, hancock: TOWER_PLAN[1]!, trump: TOWER_PLAN[2]! };

/** Towers the camera must not sit in, as [plan e, plan n, radius, roof] in metres, with a little clearance; a test checks the data. */
export const SOLIDS: [number, number, number, number][] = [
  ...TOWER_PLAN.map(([e, nn, rad], i) => [e, nn, rad * FOOT + 8, TOWERS[i]!.roofM + 15] as [number, number, number, number]),
  [-111.4, 664, 38, 194], [-58, 691.5, 38, 194],
  [-742.5, 645, 38, 222], [-867.5, 626.5, 40, 165],
  [TRIBUNE.c[0]!, TRIBUNE.c[1]!, 37, 156], [248, 852, 60, 149], [-637, 727, 125, 120],
  [LAKE.c[0]!, LAKE.c[1]!, 60, LAKE.top + 15],
];

/** SOLIDS as drawn, without the flying clearance, for the banner's sightline: the padding hid roofs seen just past a tower. */
const SCREENS: [number, number, number, number][] = [
  ...TOWER_PLAN.map(([e, nn, rad], i) => [e, nn, rad * FOOT, TOWERS[i]!.roofM] as [number, number, number, number]),
  [-111.4, 664, 20, 179], [-58, 691.5, 20, 179],
  [-742.5, 645, 30, 207], [-867.5, 626.5, 32, 150],
  [TRIBUNE.c[0]!, TRIBUNE.c[1]!, TRIBUNE.half * TRIBUNE.X, TRIBUNE.top], [WRIGLEY.clock[0]!, WRIGLEY.clock[1]!, WRIGLEY.side, WRIGLEY.top], [-637, 727, 117, 105],
  [LAKE.c[0]!, LAKE.c[1]!, (LAKE.r0 + LAKE.r1) * LAKE.X, LAKE.top],
];

// Heights in metres: [plan e, plan n, aim height, eye height, pass offset]; `face` = the side worth seeing.
// Tag anchors (plan e, n, h; a bare height stands over the roof point): the roof centre for the T, then points on the
// building's mass, highest first, for elbow and side leaders. A test checks each sits on the landmark's own dots.
const BEARING = { n: [1, 0], s: [-1, 0], e: [0, 1], w: [0, -1], wsw: [-0.423, -0.906] } as const satisfies Record<string, [number, number]>;
type PlanPt = [number, number, number];
interface Tagged { name: string; roof: number | PlanPt; body: (number | PlanPt)[]; sub?: string }
const flyBy = (key: string, e: number, nn: number, aimM: number, eyeM: number, reachM: number, tag: Tagged, face?: { from: keyof typeof BEARING; arc: number; passes: Pass[] }) => {
  const roof: PlanPt = typeof tag.roof === "number" ? [e, nn, tag.roof] : tag.roof;
  const at = (p: number | PlanPt) => (typeof p === "number" ? planToWorld(roof[0], roof[1], p) : planToWorld(...p));
  return {
    key,
    at: planToWorld(e, nn, aimM),
    label: { name: tag.name, top: at(roof), body: tag.body.map(at), ...(tag.sub ? { sub: tag.sub } : {}) },
    eyeY: planToWorld(e, nn, eyeM)[1],
    reach: reachM * WM,
    ...(face ? { face: { dir: [...BEARING[face.from]] as [number, number], arc: face.arc, passes: face.passes } } : {}),
  };
};
/** Soldier Field's turf centre, where the bowl sits along the colonnades' axis; the POI point fell beside it. */
const SOLDIER_FIELD: PlanPt = [SOLDIER.c[0]! - SOLDIER.bowl.v * Math.sin(SOLDIER.lean), SOLDIER.c[1]! + SOLDIER.bowl.v * Math.cos(SOLDIER.lean), 0.3];
const COLONNADES: PlanPt[] = [-1, 1].map((k) => [SOLDIER.c[0]! + k * SOLDIER.col.u * Math.cos(SOLDIER.lean), SOLDIER.c[1]! + k * SOLDIER.col.u * Math.sin(SOLDIER.lean), 25]);
const LAKE_BODY: PlanPt[] = [0, 1, 2].map((k) => [LAKE.c[0]! + Math.cos(LAKE.lobe + (k * Math.PI * 2) / 3) * 40 * LAKE.X, LAKE.c[1]! + Math.sin(LAKE.lobe + (k * Math.PI * 2) / 3) * 40 * LAKE.X, 150 - k * 30]);
const tower = (i: number, name: string): Tagged => {
  const r = TOWERS[i]!.roofM;
  return { name, roof: r, body: [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2].map((k) => Math.round(r * k)), sub: `${r} M` };
};

/** Front-only passes: no top-down, no side-on swing. */
const FRONT: Pass[] = ["push", "truck", "orbit", "orbit"];
const FACADE: Pass[] = [...FRONT, "crane"];

export const FLIGHT: FlightSpec = {
  landmarks: [
    flyBy("fountain", FOUNTAIN.center[0]!, FOUNTAIN.center[1]!, 30, 230, 500, { name: "Buckingham Fountain", roof: (FOUNTAIN.jetM * FX * WM) / VM, body: [8] }),
    flyBy("park", (BEAN.center[0]! + PRITZKER.stage[0]!) / 2, (BEAN.center[1]! + PRITZKER.stage[1]!) / 2, 20, 260, 540, { name: "Millennium Park", roof: [PRITZKER.stage[0]!, PRITZKER.stage[1]! + 13, 22], body: [[430, 116, 9], [BEAN.center[0]!, BEAN.center[1]!, 5]] }),
    // The whole pier (OSM 1496-2425 east, ~930 m): framed from the west-south-west so its length rakes into depth and fits portrait too.
    // Tag anchors mid-pier on Festival Hall's roof; the aim sits at the pier's midpoint.
    flyBy("wheel", PIER_MID[0] - 40, PIER_MID[1], 12, 480, 2200, { name: "Navy Pier", roof: [PIER_MID[0], PIER_MID[1], 20], body: [[1960, 1132, 20], [1990, 1034, 20], [2080, 1136, 20]] }, { from: "wsw", arc: 15, passes: FRONT }),
    flyBy("willis", LANDMARK_PLAN.willis[0], LANDMARK_PLAN.willis[1], 330, 400, 600, tower(0, "Willis Tower")),
    flyBy("hancock", LANDMARK_PLAN.hancock[0], LANDMARK_PLAN.hancock[1], 280, 340, 560, tower(1, "John Hancock Center")),
    flyBy("trump", LANDMARK_PLAN.trump[0], LANDMARK_PLAN.trump[1], 260, 320, 540, tower(2, "Trump Tower")),
    flyBy("field", MUSEUM_PLAN.field[0], MUSEUM_PLAN.field[1], 24, 210, 480, { name: "Field Museum", roof: 48, body: [30, 15] }, { from: "n", arc: 60, passes: FACADE }),
    flyBy("shedd", MUSEUM_PLAN.shedd[0], MUSEUM_PLAN.shedd[1], 22, 180, 400, { name: "Shedd Aquarium", roof: 37, body: [25, 15] }, { from: "w", arc: 60, passes: FACADE }),
    flyBy("adler", MUSEUM_PLAN.adler[0], MUSEUM_PLAN.adler[1], 22, 160, 360, { name: "Adler Planetarium", roof: 47, body: [28, 12] }),
    flyBy("marina", POI_PLAN.marina[0]!, POI_PLAN.marina[1]!, 110, 260, 380, { name: "Marina City", roof: [-58, 691.5, MARINA.top], body: [[-58, 691.5, 140], [-111.4, 664, 140], [-58, 691.5, 100], [-111.4, 664, 90], [-58, 691.5, 60]] }),
    // Wrigley and Mart anchors measured off their built footprints; the POI points fall in the street beside them.
    flyBy("wrigley", POI_PLAN.wrigley[0]!, POI_PLAN.wrigley[1]!, 75, 220, 360, { name: "Wrigley Building", roof: [236, 834, WRIGLEY.roof], body: [[283, 888, 50], [236, 834, 40]] }, { from: "s", arc: 60, passes: FACADE }),
    flyBy("tribune", POI_PLAN.tribune[0]!, POI_PLAN.tribune[1]!, 105, 230, 360, { name: "Tribune Tower", roof: [TRIBUNE.c[0]!, TRIBUNE.c[1]!, TRIBUNE.top], body: [[TRIBUNE.c[0]!, TRIBUNE.c[1]! - 17, 112], [TRIBUNE.c[0]! + 17, TRIBUNE.c[1]!, 100], [TRIBUNE.c[0]!, TRIBUNE.c[1]! - 20, 80]], sub: "141 M" }, { from: "e", arc: 60, passes: FACADE }),
    flyBy("lakepoint", POI_PLAN.lakepoint[0]!, POI_PLAN.lakepoint[1]!, 100, 340, 520, { name: "Lake Point Tower", roof: [LAKE.c[0]!, LAKE.c[1]!, LAKE.top], body: LAKE_BODY, sub: `${LAKE.top} M` }, { from: "s", arc: 60, passes: FACADE }),
    flyBy("mart", POI_PLAN.mart[0]!, POI_PLAN.mart[1]!, 55, 220, 430, { name: "Merchandise Mart", roof: [-632, 727, MART.roof], body: [[-632, 682, 45], [-632, 690, 30]] }, { from: "s", arc: 60, passes: FACADE }),
    // From across Michigan Avenue, above its west street wall, so the steps and lions face the camera (owner).
    flyBy("art", POI_PLAN.art[0]!, POI_PLAN.art[1]!, 7, 80, 240, { name: "Art Institute", roof: 20, body: [10] }, { from: "w", arc: 30, passes: FRONT }),
    flyBy("soldier", POI_PLAN.soldier[0]!, POI_PLAN.soldier[1]!, 30, 200, 420, { name: "Soldier Field", roof: SOLDIER_FIELD, body: COLONNADES }),
  ],
  // Fireworks from low at the fountain's north-east rim (Navy Pier across the harbour) or high beside Hancock; booked around a show.
  watch: {
    key: "fireworks",
    aim: planToWorld(
      FW_BURSTS.reduce((a, b) => a + b.e, 0) / FW_BURSTS.length,
      FW_BURSTS.reduce((a, b) => a + b.n, 0) / FW_BURSTS.length,
      (FW_AIM_R * FW_R_M * WM) / VM,
    ),
    vantages: [
      planToWorld(FOUNTAIN.center[0]! + 110, FOUNTAIN.center[1]! + 110, 45),
      planToWorld(LANDMARK_PLAN.hancock[0] + 120, LANDMARK_PLAN.hancock[1] - 60, 300),
    ],
    hold: [5, 8],
  },
  solids: SOLIDS.map(([e, nn, rad, top]) => {
    const [x, , z] = planToWorld(e, nn, 0);
    return { x, z, r: rad * WM, top: planToWorld(e, nn, top)[1] };
  }),
  screens: SCREENS.map(([e, nn, rad, top]) => {
    const [x, , z] = planToWorld(e, nn, 0);
    return { x, z, r: rad * WM, top: planToWorld(e, nn, top)[1] };
  }),
  cruise: GROUND_Y + 520 * VM,
  metres: { across: 1 / WM, up: 1 / VM, ground: GROUND_Y, origin: [FOUNTAIN.center[0]!, FOUNTAIN.center[1]!] },
  heli: { loop: HELI_LOOP, r: 6.5 * HELI.scale },
  floor: GROUND_Y + 25 * VM,
  perRoute: 3,
  // The fireworks join only around a show (fireworks.ts), booked from the fountain's rim when they can.
  openers: ["fountain", "wheel", "willis", "hancock", "trump"],
  near: 1000 * WM,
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
