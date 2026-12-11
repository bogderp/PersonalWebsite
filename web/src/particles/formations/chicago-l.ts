// The elevated Loop and its approaches. Track centrelines in plan metres, simplified (1.5 m) from OSM railway=subway
// bridge ways, Loop 'L' 59399770..860243565, North Side Main Line 59399775..1217577706, Lake Branch 860253724..860253744,
// South Side Elevated 59403669..860266497, Midway Branch 860269166..59520434; retrieved 2026-12-11 via the maps.mail.ru
// Overpass mirror. (c) OpenStreetMap contributors, ODbL 1.0.
import type { Pt } from "./chicago-frame";

/** Clockwise from Lake and Wells: Lake St east, Wabash south, Van Buren west, Wells north. */
const LOOP: Pt[] = [
  [-507, 388], [-506, 396], [-499, 406], [-490, 412], [-478, 414], [66, 417], [101, 417], [112, 413], [120, 405], [125, 390],
  [141, -496], [141, -530], [137, -545], [128, -553], [112, -558], [51, -559], [-22, -564], [-462, -571], [-472, -569],
  [-480, -563], [-485, -557], [-489, -547], [-507, 383], [-507, 388],
];
const NORTH: Pt[] = [
  [-507, 393], [-510, 665], [-516, 835], [-528, 860], [-543, 874], [-560, 882], [-605, 894], [-621, 904], [-636, 923],
  [-641, 942], [-654, 1601], [-658, 1621], [-664, 1633], [-710, 1683], [-719, 1696], [-724, 1711], [-737, 2142],
];
const WEST: Pt[] = [[-535, 417], [-867, 419], [-1030, 416], [-1354, 415], [-1760, 408]];
const SOUTH: Pt[] = [
  [145, -530], [148, -711], [146, -741], [133, -779], [104, -825], [92, -850], [85, -871], [81, -902], [90, -1675],
  [95, -1747], [100, -2028], [100, -2050], [93, -2140], [98, -2408], [101, -2511], [106, -2564], [104, -2706], [108, -2950],
];
const ORANGE: Pt[] = [
  [101, -2511], [101, -2603], [94, -2638], [78, -2666], [69, -2675], [51, -2688], [25, -2699], [-8, -2703], [-267, -2710],
  [-317, -2719], [-373, -2737], [-432, -2766], [-465, -2788], [-491, -2808], [-520, -2836], [-626, -2950],
];
/** Tower 12: Van Buren eastbound onto the south line. */
const TOWER12: Pt[] = [[112, -558], [126, -559], [136, -565], [144, -577], [146, -586]];
/** Tower 18's curves, simplified: the north line onto Lake St, and Wells onto the Lake St line west. */
const NW_NORTH: Pt[] = [[-510, 470], [-506, 436], [-496, 419], [-478, 414]];
const NW_WEST: Pt[] = [[-507, 388], [-512, 405], [-522, 414], [-535, 417]];

/** Elevated structure to draw. */
export const L_TRACKS: Pt[][] = [LOOP, NORTH, WEST, SOUTH, ORANGE, TOWER12, NW_NORTH, NW_WEST];

/** Elevated stations (OSM station nodes; State/Lake placed on State St by hand). */
export const L_STATIONS: Pt[] = [
  [-296, 418], [0, 416], [132, 57], [139, -264], [-95, -566], [-298, -570], [-494, -363], [-502, 46],
  [-514, 762], [-654, 1541], [-1166, 415], [95, -1621],
];

const rev = (p: Pt[]) => [...p].reverse();
/** Loop vertices i..j clockwise, wrapping past Lake and Wells when j < i; ccw walks the same stretch the other way. */
const cw = (i: number, j: number) => (j >= i ? LOOP.slice(i, j + 1) : [...LOOP.slice(i), ...LOOP.slice(1, j + 1)]);
const ccw = (i: number, j: number) => rev(cw(j, i));
const SOUTH_OR = [...SOUTH.slice(0, 15), ...ORANGE.slice(1)];

export interface LService {
  name: string;
  rgb: [number, number, number];
  path: Pt[];
  cars: number;
  trains: number;
}

// Each service runs in from the map edge, round the Loop (or through it) and back out; right-hand running puts
// opposite directions on opposite tracks. Loop vertex 4 is Lake and Wells, 10 Wabash above Van Buren, 14 Tower 12.
export const L_SERVICES: LService[] = [
  { name: "Brown", rgb: [0.85, 0.5, 0.28], cars: 8, trains: 3, path: [...rev(NORTH), ...ccw(23, 4), ...rev(NW_NORTH).slice(1, -1), ...NORTH.slice(1)] },
  { name: "Purple", rgb: [0.62, 0.42, 1], cars: 6, trains: 2, path: [...rev(NORTH).slice(0, -1), ...NW_NORTH.slice(0, -1), ...cw(4, 23), ...NORTH] },
  { name: "Pink", rgb: [1, 0.45, 0.72], cars: 6, trains: 3, path: [...rev(WEST), ...cw(4, 23).slice(0, -1), ...NW_WEST, ...WEST.slice(1)] },
  { name: "Green", rgb: [0.2, 0.9, 0.42], cars: 6, trains: 2, path: [...rev(WEST), ...cw(4, 10), ...SOUTH] },
  { name: "Green", rgb: [0.2, 0.9, 0.42], cars: 6, trains: 2, path: [...rev(SOUTH), ...ccw(10, 4), ...WEST] },
  { name: "Orange", rgb: [1, 0.5, 0.12], cars: 8, trains: 3, path: [...rev(SOUTH_OR), ...ccw(10, 14), ...TOWER12.slice(1), ...SOUTH_OR.slice(1)] },
];

/** Cumulative arc length in metres at each vertex. */
export function arcs(path: Pt[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1]! + Math.hypot(path[i]![0]! - path[i - 1]![0]!, path[i]![1]! - path[i - 1]![1]!));
  return out;
}

/** Arc positions (m) of the stations a path passes within `near` metres of, in path order. */
export function stopsOn(path: Pt[], near = 25): number[] {
  const at = arcs(path);
  const out: number[] = [];
  for (const [se, sn] of L_STATIONS as [number, number][]) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [ae, an] = path[i] as [number, number];
      const [be, bn] = path[i + 1] as [number, number];
      const [de, dn] = [be - ae, bn - an];
      const t = Math.max(0, Math.min(1, ((se - ae) * de + (sn - an) * dn) / (de * de + dn * dn || 1)));
      if (Math.hypot(se - ae - t * de, sn - an - t * dn) < near) out.push(at[i]! + t * (at[i + 1]! - at[i]!));
    }
  }
  return out.sort((a, b) => a - b).filter((s, k, a) => k === 0 || s - a[k - 1]! > 60);
}

/** Train timing: deck height (m), average running speed (m/s), dwell (s), car pitch and length (m), lane offset (m). */
export const L_RUN = { deck: 6, speed: 12, dwell: 9, pitch: 15.5, car: 14.6, lane: 2 };

/** Plan point and unit heading [e, n, de, dn] at arc `s` metres along a path. */
export function pathAt(path: Pt[], at: number[], s: number): [number, number, number, number] {
  let i = 0;
  while (i + 2 < path.length && at[i + 1]! < s) i++;
  const len = at[i + 1]! - at[i]! || 1;
  const t = Math.max(0, Math.min(1, (s - at[i]!) / len));
  const [ae, an] = path[i] as [number, number];
  const [be, bn] = path[i + 1] as [number, number];
  return [ae + (be - ae) * t, an + (bn - an) * t, (be - ae) / len, (bn - an) / len];
}

export interface LTimetable {
  /** Per leg: start time (s, after the dwell before it), start arc (m), length (m), running time (s). */
  legs: [number, number, number, number][];
  period: number;
  length: number;
  train: number;
}

/** Runs each service from its map edge to the far one plus a train length, dwelling at every station. */
export function timetable(sv: LService): LTimetable {
  const at = arcs(sv.path);
  const length = at.at(-1)!;
  const train = sv.cars * L_RUN.pitch;
  const legs: LTimetable["legs"] = [];
  let t = 0;
  let a = 0;
  [...stopsOn(sv.path), length + train].forEach((e, k) => {
    if (k > 0) t += L_RUN.dwell;
    const dur = (e - a) / L_RUN.speed;
    legs.push([t, a, e - a, dur]);
    t += dur;
    a = e;
  });
  return { legs, period: t, length, train };
}

/** Head arc (m) at time tau into the period; mirrors the shader's modeTrain. Legs from or to a stop ease in or out. */
export function headAt(tt: LTimetable, tau: number): number {
  const n = tt.legs.length;
  for (let i = 0; i < n; i++) {
    const [t0, a0, len, dur] = tt.legs[i]!;
    if (tau < t0) return a0;
    const f = (tau - t0) / dur;
    if (f < 1 || i === n - 1) return a0 + len * ease(Math.min(f, 1), i > 0, i < n - 1);
  }
  return 0;
}

function ease(f: number, from: boolean, to: boolean) {
  if (from && to) return f - Math.sin(2 * Math.PI * f) / (2 * Math.PI);
  if (from) return 1 - Math.cos((f * Math.PI) / 2);
  if (to) return Math.sin((f * Math.PI) / 2);
  return f;
}
