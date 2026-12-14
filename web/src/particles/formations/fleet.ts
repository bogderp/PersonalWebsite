import { diagram, line, outline, ring, type Group, type Pt } from "./plot";

export const FLEET_VIEW = { w: 10, h: 5.6 } as const;
// Lead sessions along the top, oldest first; the middle one is running the work below.
export const LEADS: Pt[] = [[-3.6, 1.95], [0, 1.95], [3.6, 1.95]];
export const LANES_Y = [0.55, -0.35, -1.25];
export const LANE_X: [number, number] = [-2.1, 2.0];
export const REVIEWER: Pt = [3.6, -0.35];
const NOTE = 0.5;

// The hand-off note: a page with a folded corner, sitting between two sessions.
const note = (x: number, y: number): Pt[] => [[x - NOTE / 2, y - NOTE * 0.65], [x + NOTE / 2, y - NOTE * 0.65], [x + NOTE / 2, y + NOTE * 0.4], [x + NOTE * 0.25, y + NOTE * 0.65], [x - NOTE / 2, y + NOTE * 0.65], [x - NOTE / 2, y - NOTE * 0.65]];
export const NOTES: Pt[] = [[-1.8, 1.95], [1.8, 1.95]];

const lead = LEADS[1]!;
// Tasks drop down a bus left of the lanes, so no route crosses another worker's lane.
const BUS = LANE_X[0] - 0.55;
const down = LANES_Y.map((y): Pt[] => [[lead[0] - 0.32, lead[1] - 0.25], [BUS, 1.15], [BUS, y], [LANE_X[0] - 0.2, y]]);
const lanes = LANES_Y.map((y) => line(LANE_X[0], y, LANE_X[1], y, 0.1));
const review = LANES_Y.map((y): Pt[] => [[LANE_X[1] + 0.15, y], [REVIEWER[0] - 0.42, REVIEWER[1]]]);
const merge: Pt[] = [[REVIEWER[0] - 0.2, REVIEWER[1] + 0.42], [lead[0] + 0.45, lead[1] - 0.2]];
const trail = [line(LEADS[0]![0] + 0.45, 1.95, lead[0] - 0.45, 1.95, 0.1), line(lead[0] + 0.45, 1.95, LEADS[2]![0] - 0.45, 1.95, 0.1)];

export const FLEET: Group[] = [
  { paths: [ring(lead[0], lead[1], 0.38, 0.05), ring(lead[0], lead[1], 0.14, 0.05)], step: 0.07, share: 0.08, bright: 1, tone: "on" },
  { paths: [LEADS[0]!, LEADS[2]!].map(([x, y]) => ring(x, y, 0.38, 0.05)), step: 0.08, share: 0.06, bright: 0.5, tone: "dim" },
  { paths: trail, step: 0.1, share: 0.05, bright: 0.7, tone: "mid", seq: "along" },
  { paths: NOTES.map(([x, y]) => note(x, y)), step: 0.06, share: 0.08, bright: 0.95, tone: "on", seq: "each" },
  { paths: lanes, step: 0.1, share: 0.12, bright: 0.75, tone: "mid", seq: "parallel" },
  { paths: LANES_Y.map((y) => outline(LANE_X[0] - 0.15, y - 0.18, LANE_X[1] - LANE_X[0] + 0.3, 0.36, 0.05)), step: 0.12, share: 0.08, bright: 0.35, tone: "dim" },
  { paths: [ring(REVIEWER[0], REVIEWER[1], 0.38, 0.05), ring(REVIEWER[0], REVIEWER[1], 0.14, 0.05)], step: 0.07, share: 0.07, bright: 0.95, tone: "on" },
  // Work runs down to each lane, along it in its own worktree, through review and back up to the lead.
  { paths: [...down, ...review, merge], step: 0.1, share: 0.1, bright: 0.8, tone: "mid", seq: "parallel" },
];

/** /making-of Layer 8: lead sessions passing a note, workers in their own lanes, and a reviewer. */
export const formations = { fleet: diagram(FLEET_VIEW.w, FLEET_VIEW.h, 81, FLEET) };
