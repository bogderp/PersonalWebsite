// The helicopter's lap, one pure function in plan metres: the shader's pose and the tap hit test both read it.
import { wrapDeg } from "./math";

/** A clockwise ellipse about (e, n), semi-axis `a` along north and `b` along east, flown at altitude `h` metres. */
export interface HeliLoop {
  e: number;
  n: number;
  a: number;
  b: number;
  h: number;
  /** Seconds per lap. */
  lap: number;
}

export interface HeliPose {
  e: number;
  n: number;
  h: number;
  /** Compass degrees, nose along the direction of travel. */
  hdg: number;
  /** Degrees, positive leaning right; into the turn. */
  bank: number;
  /** Degrees, positive nose down: the rotor leans the way the craft is pushed. */
  tilt: number;
}

const MAX_TILT = 26;
const TILT_V = 120;
/** Lean in degrees for a velocity along one axis (m/s): grows with speed, levelling off near MAX_TILT. */
export const tiltFor = (v: number): number => MAX_TILT * Math.tanh(v / TILT_V);

const MAX_BANK = 14;
const BANK_PER_DEG_S = 1.1;

function heading(l: HeliLoop, th: number): number {
  // Velocity of (e, n) = (e0 + b sin th, n0 + a cos th) is proportional to (b cos th, -a sin th).
  return (Math.atan2(l.b * Math.cos(th), -l.a * Math.sin(th)) * 180) / Math.PI;
}

export function heliPose(l: HeliLoop, t: number): HeliPose {
  const w = (Math.PI * 2) / l.lap;
  const th = w * t;
  const hdg = heading(l, th);
  // Turn rate by central difference; the wrap keeps it right across the +-180 seam.
  const dt = 0.05;
  const d = wrapDeg(heading(l, th + w * dt) - heading(l, th - w * dt));
  const bank = Math.max(-MAX_BANK, Math.min(MAX_BANK, (d / (2 * dt)) * BANK_PER_DEG_S));
  const v = w * Math.hypot(l.b * Math.cos(th), l.a * Math.sin(th));
  return { e: l.e + l.b * Math.sin(th), n: l.n + l.a * Math.cos(th), h: l.h, hdg, bank, tilt: tiltFor(v) };
}
