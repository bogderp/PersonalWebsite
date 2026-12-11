/** Metres off the craft's right side where the approach ends, before stepping aboard. */
export const DOOR_M = 14;
/** Seconds of the step aboard: slide in from the door while turning to the nose. */
export const BOARD_S = 2;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (u: number) => u * u * (3 - 2 * u);
const wrap = (d: number) => ((((d % 360) + 540) % 360) - 180);
const deg = (r: number) => (r * 180) / Math.PI;

/** The chase camera's distance behind and height above the craft, metres. */
export const CHASE_BACK = 230;
export const CHASE_UP = 50;
/** Seconds to orbit from the craft's side round to its tail. */
export const ORBIT_S = 3.2;

/** Approach seconds grow with distance, so far starts don't rush and near ones don't drag. */
export function approachS(dist: number): number {
  return Math.min(4, Math.max(1.8, 1.4 + dist / 3500));
}

/**
 * Pose [e, n, h, hdg, pitch] at k in [0, 1]: a straight line to the starboard door (looking at the craft from the
 * first fifth on), then after doorAt a slide aboard while the look turns 90 degrees to the craft's heading.
 */
export function swoopAt(k: number, f: number[], t: number[], doorAt = 0.6): number[] {
  const p = clamp01(k);
  const r = (t[3]! * Math.PI) / 180;
  const door = [t[0]! + Math.cos(r) * DOOR_M, t[1]! - Math.sin(r) * DOOR_M, t[2]!];
  if (p < doorAt) return lineAt(p / doorAt, f, door, t);
  const s = smooth((p - doorAt) / (1 - doorAt));
  const side = t[3]! - 90;
  return [0, 1, 2].map((i) => door[i]! + (t[i]! - door[i]!) * s).concat([side + wrap(t[3]! - side) * s, t[4]! * s]);
}

// Constant speed from f to dest; the look turns onto `at` over the first fifth and then tracks it.
function lineAt(a: number, f: number[], dest: number[], at: number[]): number[] {
  const pos = [0, 1, 2].map((i) => f[i]! + (dest[i]! - f[i]!) * a);
  const de = at[0]! - pos[0]!, dn = at[1]! - pos[1]!, dh = at[2]! - pos[2]!;
  const look = [deg(Math.atan2(de, dn)), deg(Math.atan2(dh, Math.hypot(de, dn)))];
  const s = smooth(clamp01(a / 0.2));
  return [pos[0]!, pos[1]!, pos[2]!, f[3]! + wrap(look[0]! - f[3]!) * s, f[4]! + (look[1]! - f[4]!) * s];
}

/** The chase view's approach: a straight line to CHASE_BACK off the craft's right side, ending looking at it. */
export function chaseAt(k: number, f: number[], t: number[]): number[] {
  const r = (t[3]! * Math.PI) / 180;
  const side = [t[0]! + Math.cos(r) * CHASE_BACK, t[1]! - Math.sin(r) * CHASE_BACK, t[2]! + CHASE_UP];
  return lineAt(clamp01(k), f, side, t);
}

/** Camera azimuth from the craft's nose, degrees: 90 (right side) easing round to 180 (behind). */
export const orbitDeg = (u: number): number => 90 + 90 * smooth(clamp01(u));
