/** Page-load arrangements, in shader order (uIntroKind); swarm stays 0 so posters and dev keep it. */
export const INTROS = ["swarm", "spiral", "rain", "burst", "sweep", "letters", "draw", "santa"] as const;
export type IntroName = (typeof INTROS)[number];

/** Share of December loads that get Santa; the rest pick at random (owner: bias, not always). */
export const SANTA_DECEMBER_ODDS = 0.25;

export interface IntroPick {
  name: IntroName;
  kind: number;
  /** Entry side for sweep and santa: -1 from the left, 1 from the right. */
  side: -1 | 1;
}

/** `?intro=<name>` pins one (santa included, any month); else Santa in December, else any but santa. */
export function pickIntro(o: { pin: string | null; month: number; rand: () => number }): IntroPick {
  const side = o.rand() < 0.5 ? -1 : 1;
  const pinned = INTROS.indexOf(o.pin as IntroName);
  if (pinned >= 0) return { name: INTROS[pinned]!, kind: pinned, side };
  if (o.month === 11 && o.rand() < SANTA_DECEMBER_ODDS) return { name: "santa", kind: INTROS.indexOf("santa"), side };
  const kind = Math.floor(o.rand() * (INTROS.length - 1));
  return { name: INTROS[kind]!, kind, side };
}
