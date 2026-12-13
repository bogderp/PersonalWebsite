import type { FormationId } from "./ids";

/** Seconds a via transition takes at scroll speed; the pager's own half second would skip the waypoint. */
export const VIA_S = 3;
/** Share of the progress each leg takes; the rest holds on the waypoint (about 0.85 s). */
const LEG = 0.36;

/** The formation an act's entry passes through, when the pair crosses into an act that sets one. */
export function viaOf(
  a: { act: number; index: number },
  b: { act: number; index: number },
  actVia: readonly (FormationId | undefined)[],
): FormationId | null {
  const [lo, hi] = a.index < b.index ? [a, b] : [b, a];
  return lo.act !== hi.act ? (actVia[hi.act] ?? null) : null;
}

/** Progress g (0 at the earlier beat, 1 at the later) to which side the waypoint fills and that side's morph. */
export function viaStage(g: number): { side: "A" | "B"; m: number } {
  if (g < LEG) return { side: "B", m: g / LEG };
  return { side: "A", m: Math.max(0, (g - (1 - LEG)) / LEG) };
}
