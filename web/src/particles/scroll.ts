import type { FormationDef, View } from "./types";

export interface BeatProgress {
  index: number;
  t: number;
}

const MORPH_VH = 0.95;
const MAX_JUMP_S = 2.8;

/** Beat at scroll `y` and the 0..1 morph toward the next one, which runs over the last 0.95 vh. */
export function beatProgress(y: number, tops: readonly number[], vh: number): BeatProgress {
  let i = 0;
  while (i < tops.length - 1 && y >= tops[i + 1]!) i++;
  if (i >= tops.length - 1) return { index: i, t: 0 };
  const span = vh * MORPH_VH;
  return { index: i, t: Math.min(1, Math.max(0, (y - (tops[i + 1]! - span)) / span)) };
}

export function nearestBeat(p: BeatProgress, count: number): number {
  return Math.min(count - 1, p.index + (p.t >= 0.5 ? 1 : 0));
}

/** Seconds for a timeline jump of `distancePx`; long jumps cap so they never feel like a wait. */
export function jumpDuration(distancePx: number, vh: number): number {
  return Math.min(MAX_JUMP_S, 1.1 + (Math.abs(distancePx) / vh) * 0.12);
}

export const easeInOutExpo = (x: number): number =>
  x === 0 ? 0 : x === 1 ? 1 : x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2;

export const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

export const NAME_FADE_S = 0.8;
/** Share of the dot name's draw-in by which the h1 has fully faded (owner ask). */
export const NAME_FADE_DONE = 0.75;

/** True once the h1 must start fading so it is gone at NAME_FADE_DONE of the intro after the name's upload. */
export function nameFadeDue(a: { shownAt: number | null; time: number; introS: number; real: boolean; onName: boolean }): boolean {
  return a.shownAt !== null && a.real && a.onName && a.time >= a.shownAt + a.introS * NAME_FADE_DONE - NAME_FADE_S;
}

const portraitViews = new WeakMap<FormationDef, View>();

/** The view to use for the current viewport: the portrait override merged over the base, cached per def. */
export function viewFor(def: FormationDef, portrait: boolean): View {
  if (!portrait || !def.portrait) return def.view;
  let v = portraitViews.get(def);
  if (!v) portraitViews.set(def, (v = { ...def.view, ...def.portrait }));
  return v;
}
