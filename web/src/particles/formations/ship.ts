import { diagram, outline, ring, type Group, type Pt } from "./plot";

export const SHIP_VIEW = { w: 10, h: 5.6 } as const;
export const COMMIT: Pt = [-4.2, 0.3];
// CI's end-to-end matrix: three widths by two shards (.github/workflows/ci.yml), then the other gates.
export const E2E_X = [-2.45, -1.75, -1.05];
export const E2E_Y = [1.75, 1.05];
export const GATE_Y = -0.35;
export const IMAGES: Pt = [0.75, 0.3];
export const STAGING: Pt = [2.45, 0.3];
export const PROD: Pt = [4.2, 0.3];
export const TOWER: Pt = [2.45, -1.45];
const CELL = 0.44;

const ROWS = [...E2E_Y, GATE_Y];
const cells: Pt[] = ROWS.flatMap((y) => E2E_X.map((x): Pt => [x, y]));
const box = ([x, y]: Pt, s = CELL) => outline(x - s / 2, y - s / 2, s, s, 0.05);
const [first, last] = [E2E_X[0]!, E2E_X[E2E_X.length - 1]!];
const fanOut = ROWS.map((y): Pt[] => [[COMMIT[0] + 0.45, COMMIT[1]], [first - CELL / 2 - 0.08, y]]);
const rows = ROWS.flatMap((y) => E2E_X.slice(1).map((x): Pt[] => [[x - 0.7 + CELL / 2 + 0.06, y], [x - CELL / 2 - 0.06, y]]));
const fanIn = ROWS.map((y): Pt[] => [[last + CELL / 2 + 0.08, y], [IMAGES[0] - 0.4, IMAGES[1]]]);
const toStaging: Pt[] = [[IMAGES[0] + 0.4, IMAGES[1]], [STAGING[0] - 0.45, STAGING[1]]];
const pull: Pt[] = [[TOWER[0], TOWER[1] + 0.4], [STAGING[0], STAGING[1] - 0.45]];
const handoff: Pt[] = [[STAGING[0] + 0.45, STAGING[1]], [PROD[0] - 0.45, PROD[1]]];

export const SHIP: Group[] = [
  { paths: [ring(COMMIT[0], COMMIT[1], 0.34, 0.05), ring(COMMIT[0], COMMIT[1], 0.12, 0.05)], step: 0.07, share: 0.07, bright: 1, tone: "on" },
  { paths: cells.map((c) => box(c)), step: 0.07, share: 0.2, bright: 0.85, tone: "on", seq: "each" },
  { paths: [...fanOut, ...rows, ...fanIn, toStaging, pull], step: 0.1, share: 0.14, bright: 0.8, tone: "mid", seq: "parallel" },
  { paths: [box(IMAGES, 0.7), ring(STAGING[0], STAGING[1], 0.4, 0.05)], step: 0.07, share: 0.12, bright: 0.95, tone: "on" },
  { paths: [ring(TOWER[0], TOWER[1], 0.38, 0.05)], step: 0.07, share: 0.04, bright: 0.7, tone: "mid", seq: "along" },
  // Production waits on a person: a dim, open hand-off with no comets on it.
  { paths: [ring(PROD[0], PROD[1], 0.4, 0.05), handoff], step: 0.13, share: 0.05, bright: 0.55, tone: "dim" },
];

/** /making-of Layer 7: a commit fans out to every gate; only green reaches staging, production is manual. */
export const formations = { ship: diagram(SHIP_VIEW.w, SHIP_VIEW.h, 71, SHIP) };
