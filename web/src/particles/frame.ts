import type { V3 } from "./flight";

/** Metres per local unit across and up, the ground's local y, and the plan point at the local origin. */
export interface Metres {
  across: number;
  up: number;
  ground: number;
  origin: [number, number];
}

/** Plan (east, north, height) metres to local (x, y, z); local is (north, up, east). */
export function planToLocal(m: Metres, e: number, n: number, h: number, o: V3): V3 {
  o[0] = (n - m.origin[1]) / m.across;
  o[1] = m.ground + h / m.up;
  o[2] = (e - m.origin[0]) / m.across;
  return o;
}

/** Inverse of planToLocal, written as [east, north, height]. */
export function localToPlan(m: Metres, p: ArrayLike<number>, o: V3): V3 {
  o[0] = m.origin[0] + p[2]! * m.across;
  o[1] = m.origin[1] + p[0]! * m.across;
  o[2] = (p[1]! - m.ground) * m.up;
  return o;
}

/** Local offset a to b in metres, as [east, north, height]. */
export function localDeltaM(m: Metres, a: ArrayLike<number>, b: ArrayLike<number>, o: V3): V3 {
  o[0] = (b[2]! - a[2]!) * m.across;
  o[1] = (b[0]! - a[0]!) * m.across;
  o[2] = (b[1]! - a[1]!) * m.up;
  return o;
}
