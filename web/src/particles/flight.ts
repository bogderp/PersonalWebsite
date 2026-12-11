// Fly-through camera: a random route past a formation's landmarks, in formation-local units.
// Keys are (time, eye, aim); both are sampled with a time-parameterised Catmull-Rom so speed stays smooth.
import type { Rand } from "./rand";

export type V3 = [number, number, number];

export interface Landmark {
  key: string;
  /** Point the camera aims at while passing. */
  at: V3;
  /** Eye height (local y) and horizontal offset of the pass, so the route skirts it rather than piercing it. */
  eyeY: number;
  reach: number;
}

export interface FlightSpec {
  landmarks: Landmark[];
  /** Height for long transits, above the filler blocks. */
  cruise: number;
  /** Lowest eye height the spline may dip to. */
  floor: number;
  perRoute: number;
}

interface Key {
  t: number;
  eye: V3;
  aim: V3;
  /** Landmark this key approaches or passes. */
  lm?: string;
}

export interface Flight {
  spec: FlightSpec;
  rand: Rand;
  keys: Key[];
  last: string | null;
  /** Landmark keys in visit order, for tests and the e2e probe. */
  route: string[];
}

const PASS_S = 2.4;
const ENTRY_S = 5;

export function startFlight(spec: FlightSpec, eye: V3, aim: V3, rand: Rand): Flight {
  const f: Flight = { spec, rand, keys: [{ t: 0, eye, aim }], last: null, route: [] };
  extend(f);
  return f;
}

/** Appends the next `perRoute` landmarks, never repeating the one just passed. */
function extend(f: Flight) {
  const { spec, rand } = f;
  const pool = spec.landmarks.filter((l) => l.key !== f.last);
  const picks: Landmark[] = [];
  while (picks.length < Math.min(spec.perRoute, pool.length)) picks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  for (const l of picks) {
    const prev = f.keys[f.keys.length - 1]!;
    const entry = f.keys.length === 1;
    let dx = l.at[0] - prev.eye[0];
    let dz = l.at[2] - prev.eye[2];
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-3) [dx, dz] = [1, 0];
    else [dx, dz] = [dx / dl, dz / dl];
    const sign = rand() < 0.5 ? -1 : 1;
    const sx = -dz * sign;
    const sz = dx * sign;
    const d = l.reach * (0.85 + 0.3 * rand());
    const a = d * 0.9;
    const y = l.eyeY * (0.9 + 0.2 * rand());
    const p1: V3 = [l.at[0] + sx * d - dx * a, y, l.at[2] + sz * d - dz * a];
    const p2: V3 = [l.at[0] + sx * d + dx * a, y, l.at[2] + sz * d + dz * a];
    const run = Math.hypot(p1[0] - prev.eye[0], p1[2] - prev.eye[2]);
    const span = entry ? ENTRY_S : Math.min(4.6, Math.max(2.6, run / 1.7));
    // Long hops climb over the blocks in between; the entry dive comes down from the overview.
    if (entry || run > 2.5) {
      const k = entry ? 0.6 : 0.5;
      const mid: V3 = [
        prev.eye[0] + (p1[0] - prev.eye[0]) * k,
        entry ? Math.max(spec.cruise, prev.eye[1] * 0.25) : Math.max(spec.cruise, prev.eye[1], y),
        prev.eye[2] + (p1[2] - prev.eye[2]) * k,
      ];
      f.keys.push({ t: prev.t + span * k, eye: mid, aim: [...l.at], lm: l.key });
    }
    f.keys.push({ t: prev.t + span, eye: p1, aim: [...l.at], lm: l.key });
    // Aim stays on the landmark through the pass so it holds the art region while the camera swings round it.
    f.keys.push({ t: prev.t + span + PASS_S, eye: p2, aim: [...l.at], lm: l.key });
    f.route.push(l.key);
    f.last = l.key;
  }
}

// Barry-Goldman pyramid: Catmull-Rom with knots at the key times, so uneven spans don't jerk.
function cr(p0: number, p1: number, p2: number, p3: number, t0: number, t1: number, t2: number, t3: number, t: number) {
  const a1 = ((t1 - t) * p0 + (t - t0) * p1) / (t1 - t0);
  const a2 = ((t2 - t) * p1 + (t - t1) * p2) / (t2 - t1);
  const a3 = ((t3 - t) * p2 + (t - t2) * p3) / (t3 - t2);
  const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
  const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
  return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
}

/** Eye and aim at flight time `t` (seconds since the start), extending the route as it runs out. */
export function flightPose(f: Flight, t: number, eye: V3, aim: V3) {
  while (f.keys[f.keys.length - 2]!.t <= t) extend(f);
  const ks = f.keys;
  let i = 0;
  while (ks[i + 1]!.t <= t) i++;
  // Old keys are dead weight once two behind; keep one before the segment for the spline.
  if (i > 3) {
    ks.splice(0, i - 1);
    i = 1;
  }
  const k1 = ks[i]!;
  const k2 = ks[i + 1]!;
  const k0 = ks[i - 1] ?? { t: 2 * k1.t - k2.t, eye: k1.eye.map((v, c) => 2 * v - k2.eye[c]!) as V3, aim: k1.aim.map((v, c) => 2 * v - k2.aim[c]!) as V3 };
  const k3 = ks[i + 2]!;
  const tt = Math.max(k1.t, Math.min(k2.t, t));
  for (let c = 0; c < 3; c++) {
    eye[c] = cr(k0.eye[c]!, k1.eye[c]!, k2.eye[c]!, k3.eye[c]!, k0.t, k1.t, k2.t, k3.t, tt);
    aim[c] = cr(k0.aim[c]!, k1.aim[c]!, k2.aim[c]!, k3.aim[c]!, k0.t, k1.t, k2.t, k3.t, tt);
  }
  eye[1] = Math.max(eye[1], f.spec.floor);
}

/** Landmark the camera is heading to or passing at time `t` (switching as a pass ends), then the one after. */
export function flightAhead(f: Flight, t: number): string[] {
  const out: string[] = [];
  for (const k of f.keys) if (k.t > t && k.lm && out.at(-1) !== k.lm && out.push(k.lm) >= 2) break;
  return out;
}

/** Column-major view matrix looking from `eye` at `aim`. */
export function lookAt(o: Float32Array, eye: V3, aim: V3, up: V3) {
  let zx = eye[0] - aim[0], zy = eye[1] - aim[1], zz = eye[2] - aim[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
}
