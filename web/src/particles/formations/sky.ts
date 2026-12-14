import { arc, diagram, line, ring, type Group, type Pt } from "./plot";

export const SKY_VIEW = { w: 10, h: 5.6 } as const;
export const ROOM: Pt = [0, -0.7];
export const HELIS: { at: Pt; face: 1 | -1 }[] = [
  { at: [-3.4, 1.4], face: 1 },
  { at: [0.1, 2.05], face: 1 },
  { at: [3.4, 1.3], face: -1 },
];
export const WATCHER: Pt = [3.5, -1.75];

const heli = ({ at: [x, y], face: f }: (typeof HELIS)[number]): Pt[][] => [
  arc(0, 0, 1, 0, 2 * Math.PI).map(([u, v]) => [x + u * 0.38, y + v * 0.2] as Pt),
  [[x - f * 0.38, y + 0.03], [x - f * 1.0, y + 0.08], [x - f * 1.06, y + 0.26]],
  [[x - 0.32, y - 0.34], [x + 0.32, y - 0.34]],
  [[x - 0.16, y - 0.34], [x - 0.12, y - 0.18]],
  [[x + 0.16, y - 0.34], [x + 0.12, y - 0.18]],
  [[x, y + 0.2], [x, y + 0.3]],
];
const rotorAt = (h: (typeof HELIS)[number]): Pt => [h.at[0], h.at[1] + 0.31];
// Links stop short of the shapes they join, so comets arrive at the ring, not through it.
const toward = (a: Pt, b: Pt, ra: number, rb: number): Pt[] => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  return [[a[0] + ux * ra, a[1] + uy * ra], [b[0] - ux * rb, b[1] - uy * rb]];
};
const links = HELIS.map((h) => toward(h.at, ROOM, 0.5, 0.75));
const watch = toward(ROOM, [WATCHER[0], WATCHER[1] + 0.3], 0.75, 0.55);
const screen: Pt[] = [[WATCHER[0] - 0.5, WATCHER[1]], [WATCHER[0] + 0.5, WATCHER[1]], [WATCHER[0] + 0.5, WATCHER[1] + 0.62], [WATCHER[0] - 0.5, WATCHER[1] + 0.62], [WATCHER[0] - 0.5, WATCHER[1]]];

export const SKY: Group[] = [
  { paths: [ring(ROOM[0], ROOM[1], 0.65, 0.05), ring(ROOM[0], ROOM[1], 0.26, 0.05)], step: 0.08, share: 0.14, bright: 1, tone: "on" },
  { paths: HELIS.flatMap(heli), step: 0.06, share: 0.26, bright: 0.85, tone: "on" },
  ...HELIS.map((h): Group => ({ paths: [line(h.at[0] - 0.75, h.at[1] + 0.31, h.at[0] + 0.75, h.at[1] + 0.31, 0.1)], step: 0.06, share: 0.025, bright: 0.9, tone: "mid", spin: rotorAt(h) })),
  // Poses run from each pilot into the room; the watcher's link only carries snapshots out.
  { paths: [...links, watch], step: 0.09, share: 0.1, bright: 0.85, tone: "mid", seq: "parallel" },
  { paths: [screen, [[WATCHER[0], WATCHER[1]], [WATCHER[0], WATCHER[1] - 0.25]], [[WATCHER[0] - 0.25, WATCHER[1] - 0.25], [WATCHER[0] + 0.25, WATCHER[1] - 0.25]]], step: 0.07, share: 0.06, bright: 0.6, tone: "mid" },
];

/** /making-of Layer 6: helicopters around one shared room, and a visitor who only watches. */
export const formations = { sky: diagram(SKY_VIEW.w, SKY_VIEW.h, 61, SKY) };
