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
  /** Pass direction (x, z) for a landmark that only reads face-on, e.g. a wheel; either way along it. */
  axis?: [number, number];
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
}

export interface Flight {
  spec: FlightSpec;
  rand: Rand;
  keys: Key[];
  last: string | null;
  /** Landmark keys in visit order, for tests and the e2e probe. */
  route: string[];
}

/** Cruise speed in local units per second, held through every pass so the tour never lingers. */
const SPEED = 1.05;
const ENTRY_S = 6;
/** Radius of the arcs that swing the route round to a landmark behind it. */
const TURN_R = 1.1;

export function startFlight(spec: FlightSpec, eye: V3, aim: V3, rand: Rand): Flight {
  const f: Flight = { spec, rand, keys: [{ t: 0, eye, aim }], last: null, route: [] };
  extend(f);
  return f;
}

const unit2 = (x: number, z: number): [number, number] => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
const hdist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Appends the next `perRoute` landmarks from the current key, never repeating the one just passed. */
function extend(f: Flight) {
  const { spec, rand } = f;
  const pool = spec.landmarks.filter((l) => l.key !== f.last);
  const picks: Landmark[] = [];
  while (picks.length < Math.min(spec.perRoute, pool.length)) picks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  const last = () => f.keys[f.keys.length - 1]!;
  const at = (eye: V3, aim: V3, dt?: number) => {
    const p = last();
    f.keys.push({ t: p.t + Math.max(0.2, dt ?? hdist(p.eye, eye) / SPEED), eye, aim });
  };
  const heading = (): [number, number] | null => {
    const ref = f.keys[f.keys.length - 2];
    return ref ? unit2(last().eye[0] - ref.eye[0], last().eye[2] - ref.eye[2]) : null;
  };
  for (const l of picks) {
    const entry = f.keys.length === 1;
    // A landmark behind would make a hairpin that stalls the spline; swing round to it in wide arcs instead.
    for (let i = 0; i < 4; i++) {
      const h = heading();
      const cur = last().eye;
      const [gx, gz] = unit2(l.at[0] - cur[0], l.at[2] - cur[2]);
      if (!h || h[0] * gx + h[1] * gz > 0.4) break;
      const side = h[0] * gz - h[1] * gx >= 0 ? 1 : -1;
      at([cur[0] + (h[0] * 0.8 - h[1] * side) * TURN_R, cur[1], cur[2] + (h[1] * 0.8 + h[0] * side) * TURN_R], [...l.at]);
    }
    const from = last();
    let [dx, dz] = unit2(l.at[0] - from.eye[0], l.at[2] - from.eye[2]);
    if (l.axis) [dx, dz] = dx * l.axis[0] + dz * l.axis[1] >= 0 ? l.axis : [-l.axis[0], -l.axis[1]];
    const dl = Math.hypot(l.at[0] - from.eye[0], l.at[2] - from.eye[2]);
    const d = l.reach * (0.85 + 0.3 * rand());
    const a = d * 0.9;
    const y = l.eyeY * (0.9 + 0.2 * rand());
    const pass = (sign: number): [V3, V3] => [
      [l.at[0] - dz * sign * d - dx * a, y, l.at[2] + dx * sign * d - dz * a],
      [l.at[0] - dz * sign * d + dx * a, y, l.at[2] + dx * sign * d + dz * a],
    ];
    // Usually pass on the side that bends the current heading least, so route handovers read as one line.
    let sign = rand() < 0.5 ? -1 : 1;
    const h = heading();
    if (h && rand() < 0.75) {
      const bend = (s: number) => (pass(s)[0][0] - from.eye[0]) * h[0] + (pass(s)[0][2] - from.eye[2]) * h[1];
      sign = bend(1) >= bend(-1) ? 1 : -1;
    }
    const [p1, p2] = pass(sign);
    // Long hops climb over the blocks in between; the entry dive comes down from the overview.
    const run = Math.hypot(p1[0] - from.eye[0], p1[2] - from.eye[2]);
    if (entry || run > 2.5) {
      const k = entry ? 0.6 : 0.5;
      const mid: V3 = [
        from.eye[0] + (p1[0] - from.eye[0]) * k,
        entry ? Math.max(spec.cruise, from.eye[1] * 0.25) : Math.max(spec.cruise, from.eye[1], y),
        from.eye[2] + (p1[2] - from.eye[2]) * k,
      ];
      at(mid, [...l.at], entry ? ENTRY_S * k : undefined);
    }
    // Too close to set up the approach: go straight into the pass.
    if (entry || dl > a * 1.6) at(p1, [...l.at], entry ? ENTRY_S * 0.4 + 0.5 : undefined);
    // The aim stays on the landmark through the pass, then swings to the next one on the way out.
    at(p2, [...l.at]);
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
