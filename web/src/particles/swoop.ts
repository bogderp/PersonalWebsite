import { clamp01, smooth, wrapDeg } from "./math";

/** Metres off the craft's right side where the approach ends, before stepping aboard. */
export const DOOR_M = 14;
/** Seconds of the step aboard: slide in from the door while turning to the nose. */
export const BOARD_S = 2;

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
  return [0, 1, 2].map((i) => door[i]! + (t[i]! - door[i]!) * s).concat([side + wrapDeg(t[3]! - side) * s, t[4]! * s]);
}

// Constant speed from f to dest; the look turns onto `at` over the first fifth and then tracks it.
function lineAt(a: number, f: number[], dest: number[], at: number[]): number[] {
  const pos = [0, 1, 2].map((i) => f[i]! + (dest[i]! - f[i]!) * a);
  const de = at[0]! - pos[0]!, dn = at[1]! - pos[1]!, dh = at[2]! - pos[2]!;
  const look = [deg(Math.atan2(de, dn)), deg(Math.atan2(dh, Math.hypot(de, dn)))];
  const s = smooth(clamp01(a / 0.2));
  return [pos[0]!, pos[1]!, pos[2]!, f[3]! + wrapDeg(look[0]! - f[3]!) * s, f[4]! + (look[1]! - f[4]!) * s];
}

/** Fraction of the chase swoop spent on the straight approach; the rest is the arc round to the tail. */
export const TURN_AT = 0.45;
/** Orbit radius round the craft's centre: the chase pose's distance, well clear of its body. */
export const CHASE_R = Math.hypot(CHASE_BACK, CHASE_UP);

type V3 = [number, number, number];
const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

// Direction u0 to uc by azimuth the shorter way round and a linear elevation: it never goes over the craft's top.
function arcDir(u0: V3, uc: V3, s: number): V3 {
  const az0 = deg(Math.atan2(u0[0], u0[1])), el0 = deg(Math.asin(u0[2]));
  const elc = deg(Math.asin(uc[2]));
  let da = wrapDeg(deg(Math.atan2(uc[0], uc[1])) - az0);
  if (Math.abs(da) > 179.99) da = 180;
  const az = ((az0 + da * s) * Math.PI) / 180, el = ((el0 + (elc - el0) * s) * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)];
}

// Camera position and the raw, wrapped look yaw/pitch at k.
function chaseRaw(k: number, f: number[], t: number[]): { pos: V3; yaw: number; pitch: number } {
  const r = (t[3]! * Math.PI) / 180, p = (t[4]! * Math.PI) / 180;
  const [fe, fn] = [Math.sin(r), Math.cos(r)];
  const d0: V3 = [f[0]! - t[0]!, f[1]! - t[1]!, f[2]! - t[2]!];
  const d = Math.hypot(d0[0], d0[1], d0[2]);
  // The camera stays on the ray it started on, so the near side is the side it already faces.
  const u0: V3 = d > 1 ? unit(d0) : unit([fn, -fe, 0]);
  const uc = unit([-fe * CHASE_BACK, -fn * CHASE_BACK, CHASE_UP]);
  const a = clamp01(k / TURN_AT), b = clamp01((k - TURN_AT) / (1 - TURN_AT));
  const u = b > 0 ? arcDir(u0, uc, smooth(b)) : u0;
  const m = b > 0 ? CHASE_R : (1 - a) * d + a * CHASE_R;
  const pos: V3 = [t[0]! + u[0] * m, t[1]! + u[1] * m, t[2]! + u[2] * m];
  // The look settles 100 m ahead of the craft by the end, the chase view's usual aim.
  const ahead = 100 * smooth(b);
  const at: V3 = [t[0]! + fe * Math.cos(p) * ahead, t[1]! + fn * Math.cos(p) * ahead, t[2]! + Math.sin(p) * ahead];
  const de = at[0] - pos[0], dn = at[1] - pos[1], dh = at[2] - pos[2];
  return { pos, yaw: deg(Math.atan2(de, dn)), pitch: deg(Math.atan2(dh, Math.hypot(de, dn))) };
}

/**
 * The chase approach: straight in along the camera's own line to the craft until CHASE_R away, then an arc at that
 * radius round to the tail pose. Yaw is unwrapped by stepping, so it never flips; the target may move between calls.
 */
export function chaseAt(k: number, f: number[], t: number[]): number[] {
  const p = clamp01(k);
  const n = Math.max(1, Math.ceil(p * 48));
  const first = chaseRaw(0, f, t);
  let prev = first.yaw, un = 0;
  for (let i = 1; i <= n; i++) {
    const y = chaseRaw((p * i) / n, f, t).yaw;
    un += wrapDeg(y - prev);
    prev = y;
  }
  const cur = chaseRaw(p, f, t);
  const s = smooth(clamp01(p / 0.2));
  const yaw = f[3]! + wrapDeg(first.yaw - f[3]!) * s + un;
  return [cur.pos[0], cur.pos[1], cur.pos[2], yaw, f[4]! + (cur.pitch - f[4]!) * s];
}

/** Camera azimuth from the craft's nose, degrees: 90 (right side) easing round to 180 (behind). */
export const orbitDeg = (u: number): number => 90 + 90 * smooth(clamp01(u));
