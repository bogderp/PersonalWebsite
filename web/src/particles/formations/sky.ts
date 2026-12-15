import { diagram, line, type Group, type Pt } from "./plot";

export const SKY_VIEW = { w: 10, h: 5.6 } as const;
// The chapter is censored, so the diagram never shows what it hides: a skyline and one faint light.
const LIGHT: Pt = [0.6, 0.9];
const ROOFS: Pt[] = [[-4.6, -2.2], [-4.6, -1.5], [-3.7, -1.5], [-3.7, -1.1], [-2.9, -1.1], [-2.9, -1.7], [-1.6, -1.7], [-1.6, -0.9], [-0.9, -0.9], [-0.9, -1.6], [0.6, -1.6], [0.6, -1.25], [1.7, -1.25], [1.7, -1.8], [3.0, -1.8], [3.0, -1.0], [3.6, -1.0], [3.6, -1.6], [4.6, -1.6], [4.6, -2.2]];

export const SKY: Group[] = [
  { paths: [ROOFS], step: 0.1, share: 0.5, bright: 0.35, tone: "dim" },
  { paths: [line(LIGHT[0] - 0.1, LIGHT[1], LIGHT[0] + 0.1, LIGHT[1], 0.05)], step: 0.05, share: 0.06, bright: 0.45, tone: "mid" },
];

/** /making-of "One more layer": an empty skyline, the same before and after the spoiler opens. */
export const formations = { sky: diagram(SKY_VIEW.w, SKY_VIEW.h, 61, SKY) };
