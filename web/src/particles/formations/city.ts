import { arc, curve, diagram, line, outline, type Group, type Pt } from "./plot";

export const CITY_VIEW = { w: 10, h: 5.6 } as const;
const GROUND = -2.2;
export const TOWERS = [
  { x: -3.9, w: 0.6, h: 2.2 },
  { x: -2.65, w: 0.6, h: 3.1 },
  { x: -1.35, w: 0.7, h: 1.7 },
  { x: -0.15, w: 0.55, h: 3.7 },
  { x: 1.15, w: 0.65, h: 2.3 },
  { x: 2.45, w: 0.55, h: 2.9 },
  { x: 3.65, w: 0.7, h: 1.9 },
];
const top = (k: number) => GROUND + TOWERS[k]!.h;
const mid = (k: number) => TOWERS[k]!.x + TOWERS[k]!.w / 2;
export const ORBIT_AT: Pt = [mid(1), top(1) + 0.95];

// The tour, as shot types: a crane rise, an orbit over a tower, a lateral truck, a push-in, then out.
const ORBIT_R = 0.55;
const enter = (160 * Math.PI) / 180;
const leave = enter - 2 * Math.PI - (140 * Math.PI) / 180;
const loop = arc(ORBIT_AT[0], ORBIT_AT[1], ORBIT_R, enter, leave);
const loopIn = loop[0]!;
const loopOut = loop[loop.length - 1]!;
export const TOUR: Pt[] = [
  ...curve([-4.7, -0.9], [-4.5, 1.9], loopIn, 0.05),
  ...loop,
  ...curve(loopOut, [-0.9, 2.5], [0.7, 2.45], 0.05),
  ...curve([0.7, 2.45], [mid(4), -0.1], [2.1, 2.2], 0.05),
  ...curve([2.1, 2.2], [3.7, 2.65], [4.7, 1.4], 0.05),
];

// Camera marks spaced along the tour; the sequence lights one at a time, so the camera reads as moving.
const MARKS = 9;
const cam = ([x, y]: Pt): Pt[] => [[x - 0.13, y + 0.12], [x + 0.13, y + 0.12], [x, y - 0.1], [x - 0.13, y + 0.12]];
const marks = Array.from({ length: MARKS }, (_, i) => TOUR[Math.round(((i + 0.5) * (TOUR.length - 1)) / MARKS)]!);

// A survey tag over every tower: a stem and a flag.
const tag = (k: number): Pt[] => [[mid(k), top(k) + 0.08], [mid(k), top(k) + 0.42], [mid(k) + 0.32, top(k) + 0.42]];

export const CITY: Group[] = [
  { paths: [line(-4.8, GROUND, 4.8, GROUND, 0.5)], step: 0.12, share: 0.04, bright: 0.45, tone: "dim" },
  { paths: TOWERS.map((t) => outline(t.x, GROUND, t.w, t.h, 0.5)), step: 0.12, share: 0.22, bright: 0.6, tone: "mid" },
  { paths: TOWERS.map((_, k) => tag(k)), step: 0.08, share: 0.07, bright: 0.85, tone: "on" },
  { paths: [TOUR], step: 0.09, share: 0.3, bright: 0.8, tone: "on", seq: "along" },
  { paths: marks.map(cam), step: 0.05, share: 0.12, bright: 1, tone: "on", seq: "each" },
];

/** /making-of Layer 5: the fly-by drawn as its shot list over a few towers, a camera running the route. */
export const formations = { city: diagram(CITY_VIEW.w, CITY_VIEW.h, 51, CITY) };
