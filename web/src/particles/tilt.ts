// Phone tilt as extra yaw/pitch for a formation, fed into the same user-rotation state drags use.
import { damp } from "./scroll";

export const TILT_MAX = 0.5;
// The model is a flat plate, so 1:1 reads timid; 1.6x makes a wrist flick register.
export const TILT_GAIN = 1.6;
const RATE = 7;
// Phones fire deviceorientation continuously even when held still, so a gap this long means the sensor stopped.
export const TILT_STALE_MS = 2500;

export interface Pose {
  beta: number;
  gamma: number;
}
export interface Tilt {
  yaw: number;
  pitch: number;
}

const clamp = (v: number) => Math.max(-TILT_MAX, Math.min(TILT_MAX, v));
// gamma is -90..90 and beta wraps at 180, so a pose delta can straddle the seam.
const wrap = (d: number, turn: number) => d - turn * Math.round(d / turn);

/** Tilt relative to the pose held on entry, scaled and clamped to about 29 degrees. */
export function tiltTarget(ref: Pose, now: Pose): Tilt {
  const rad = (Math.PI / 180) * TILT_GAIN;
  return {
    yaw: clamp(wrap(now.gamma - ref.gamma, 180) * rad),
    pitch: clamp(wrap(now.beta - ref.beta, 360) * rad),
  };
}

export function tiltSmooth(cur: Tilt, target: Tilt, dt: number): Tilt {
  const k = damp(RATE, dt);
  return { yaw: cur.yaw + (target.yaw - cur.yaw) * k, pitch: cur.pitch + (target.pitch - cur.pitch) * k };
}

export interface TiltOptions {
  /** Checked on activation: touch device, motion allowed. */
  allowed(): boolean;
}
export interface TiltInput {
  setActive(on: boolean): void;
  /** Smoothed tilt, easing back to zero when off; null once settled at rest. */
  step(dt: number, held: boolean): Tilt | null;
  /** True while orientation events keep arriving for the active beat. */
  live(now: number): boolean;
}

type Ask = { requestPermission?: () => Promise<string> };

export function createTilt(o: TiltOptions): TiltInput {
  let ctl: AbortController | null = null;
  let ref: Pose | null = null;
  let latest: Pose | null = null;
  let lastAt = -Infinity;
  const zero: Tilt = { yaw: 0, pitch: 0 };
  let cur = zero;

  const listen = (c: AbortController, onEvent: () => void) => {
    addEventListener(
      "deviceorientation",
      (e) => {
        if (e.beta == null || e.gamma == null) return;
        latest = { beta: e.beta, gamma: e.gamma };
        lastAt = performance.now();
        ref ??= latest;
        onEvent();
      },
      { signal: c.signal, passive: true },
    );
  };

  return {
    setActive(on) {
      if (!on) {
        ctl?.abort();
        ctl = null;
        latest = ref = null;
        lastAt = -Infinity;
        return;
      }
      if (ctl || !o.allowed()) return;
      const mine = (ctl = new AbortController());
      const taps = new AbortController();
      mine.signal.addEventListener("abort", () => taps.abort());
      // Listen before asking: where access is already granted, events flow with no tap at all.
      listen(mine, () => taps.abort());
      const ask = (globalThis as { DeviceOrientationEvent?: Ask }).DeviceOrientationEvent?.requestPermission;
      if (typeof ask !== "function") return;
      const request = () => ask.call(DeviceOrientationEvent);
      // iOS resolves a grant from an earlier page without a gesture; a first ask rejects until the visitor taps.
      request().then(
        (r) => r === "granted" && taps.abort(),
        () => {},
      );
      // touchend too: a drag on the canvas can swallow the click, and iOS counts touchend as a gesture.
      const once = () => {
        taps.abort();
        request().catch(() => {});
      };
      addEventListener("touchend", once, { signal: taps.signal });
      addEventListener("click", once, { signal: taps.signal });
    },
    step(dt, held) {
      const target = ctl && latest && ref && !held ? tiltTarget(ref, latest) : zero;
      cur = tiltSmooth(cur, target, dt);
      if (target === zero && Math.abs(cur.yaw) + Math.abs(cur.pitch) < 1e-4) {
        cur = zero;
        return null;
      }
      return cur;
    },
    live(now) {
      return !!ctl && now - lastAt < TILT_STALE_MS;
    },
  };
}
