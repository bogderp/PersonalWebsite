import { diagram, line, type Group, type Pt } from "./plot";

export const SKY_VIEW = { w: 10, h: 5.6 } as const;
// The chapter is a riddle with a hidden answer, so the diagram only sets the scene: one craft over a far skyline.
export const HELI: Pt = [0.6, 0.9];
const [x, y] = HELI;
const ROOFS: Pt[] = [[-4.6, -2.2], [-4.6, -1.5], [-3.7, -1.5], [-3.7, -1.1], [-2.9, -1.1], [-2.9, -1.7], [-1.6, -1.7], [-1.6, -0.9], [-0.9, -0.9], [-0.9, -1.6], [0.6, -1.6], [0.6, -1.25], [1.7, -1.25], [1.7, -1.8], [3.0, -1.8], [3.0, -1.0], [3.6, -1.0], [3.6, -1.6], [4.6, -1.6], [4.6, -2.2]];
const body: Pt[][] = [
  Array.from({ length: 33 }, (_, i): Pt => [x + Math.cos((i / 32) * 2 * Math.PI) * 0.5, y + Math.sin((i / 32) * 2 * Math.PI) * 0.26]),
  [[x - 0.5, y + 0.04], [x - 1.3, y + 0.1], [x - 1.38, y + 0.34]],
  [[x - 0.42, y - 0.44], [x + 0.42, y - 0.44]],
  [[x - 0.2, y - 0.44], [x - 0.15, y - 0.24]],
  [[x + 0.2, y - 0.44], [x + 0.15, y - 0.24]],
  [[x, y + 0.26], [x, y + 0.4]],
];

export const SKY: Group[] = [
  { paths: [ROOFS], step: 0.1, share: 0.22, bright: 0.35, tone: "dim" },
  { paths: body, step: 0.06, share: 0.28, bright: 0.6, tone: "mid" },
  { paths: [line(x - 1, y + 0.4, x + 1, y + 0.4, 0.1)], step: 0.06, share: 0.05, bright: 0.7, tone: "mid", spin: [x, y + 0.4] },
];

/** /making-of "Above the city": one helicopter over the skyline, kept quiet so it doesn't answer the riddle. */
export const formations = { sky: diagram(SKY_VIEW.w, SKY_VIEW.h, 61, SKY) };
