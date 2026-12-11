/** Boarding profile: position is linear in k (constant speed); heading and pitch turn only after TURN_AT. */
export const TURN_AT = 0.8;

export function swoopAt(k: number, f: number[], t: number[]): number[] {
  const p = Math.min(1, Math.max(0, k));
  const u = Math.min(1, Math.max(0, (p - TURN_AT) / (1 - TURN_AT)));
  const s = u * u * (3 - 2 * u);
  const lerp = (i: number, w: number) => f[i]! + (t[i]! - f[i]!) * w;
  // Shortest way round, so the turn never spins the long way.
  const hdg = f[3]! + ((((t[3]! - f[3]!) % 360) + 540) % 360 - 180) * s;
  return [lerp(0, p), lerp(1, p), lerp(2, p), hdg, lerp(4, s)];
}
