/** Page-load arrangements; santa stays last (the random pick skips it). */
export const INTROS = ["swarm", "spiral", "rain", "sweep", "letters", "draw", "santa"] as const;
export type IntroName = (typeof INTROS)[number];
/** Shader uIntroKind per intro; swarm stays 0 so posters and dev keep it. 3 was burst (owner removed it). */
export const INTRO_KIND: Record<IntroName, number> = { swarm: 0, spiral: 1, rain: 2, sweep: 4, letters: 5, draw: 6, santa: 7 };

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
  if (pinned >= 0) return { name: INTROS[pinned]!, kind: INTRO_KIND[INTROS[pinned]!], side };
  if (o.month === 11 && o.rand() < SANTA_DECEMBER_ODDS) return { name: "santa", kind: INTRO_KIND.santa, side };
  const name = INTROS[Math.floor(o.rand() * (INTROS.length - 1))]!;
  return { name, kind: INTRO_KIND[name], side };
}
