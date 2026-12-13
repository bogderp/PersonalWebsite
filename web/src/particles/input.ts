// Drag, touch and touchpad rotation. Events store raw deltas only; the frame loop calls take()
// and dragStep(), so nothing here reads layout or touches the engine.
import { damp } from "./math";

export const YAW_PER_PX = 0.0065;
export const PITCH_PER_PX = 0.0045;
export const PITCH_MIN = -0.45;
export const PITCH_MAX = 0.65;
const OVERSHOOT = 0.25;
const LOCK_PX = 6;

/** Rotation the user added on top of a formation's own idle spin or swing. */
export interface DragState {
  yaw: number;
  yawVel: number;
  pitch: number;
  pitchVel: number;
}
export interface DragInput {
  /** Pointer travel since the last step, in CSS px. */
  dx: number;
  dy: number;
  held: boolean;
  /** Idle spin in rad/s; held frames cancel it so the shape tracks the pointer. */
  idle: number;
  swing: boolean;
}

export const lockAxis = (dx: number, dy: number): "x" | "y" | null =>
  Math.hypot(dx, dy) <= LOCK_PX ? null : Math.abs(dx) >= Math.abs(dy) ? "x" : "y";

// Exact integral of a velocity decaying at rate k, so the result does not depend on frame rate.
const coast = (v: number, k: number, dt: number): [number, number] => {
  const e = Math.exp(-k * dt);
  return [(v * (1 - e)) / k, v * e];
};

export function dragStep(s: DragState, i: DragInput, dt: number): DragState {
  if (!(dt > 0)) return s;
  let { yaw, yawVel, pitch, pitchVel } = s;
  if (i.held) {
    const yawStep = i.dx * YAW_PER_PX - i.idle * dt;
    let pitchStep = i.dy * PITCH_PER_PX;
    if ((pitch > PITCH_MAX && pitchStep > 0) || (pitch < PITCH_MIN && pitchStep < 0)) pitchStep *= 0.25;
    yaw += yawStep;
    pitch += pitchStep;
    const b = damp(18, dt);
    yawVel += (yawStep / dt - yawVel) * b;
    pitchVel += (pitchStep / dt - pitchVel) * b;
  } else {
    const [dy, vy] = coast(yawVel, i.swing ? 2.5 : 1.1, dt);
    yaw += dy;
    yawVel = vy;
    if (i.swing) yaw -= yaw * damp(0.9, dt);
    const [dp, vp] = coast(pitchVel, 5, dt);
    pitch += dp;
    pitchVel = vp;
    pitch -= pitch * damp(0.9, dt);
    if (pitch > PITCH_MAX) pitch += (PITCH_MAX - pitch) * damp(8, dt);
    if (pitch < PITCH_MIN) pitch += (PITCH_MIN - pitch) * damp(8, dt);
  }
  pitch = Math.min(PITCH_MAX + OVERSHOOT, Math.max(PITCH_MIN - OVERSHOOT, pitch));
  return { yaw, yawVel, pitch, pitchVel };
}

export interface InputOptions {
  signal: AbortSignal;
  canDrag(): boolean;
  /** Reads cached layout only. */
  inRegion(x: number, y: number): boolean;
  /** Fires where a drag or touchpad swipe starts, before any of its moves. */
  onStart?(x: number, y: number): void;
  /** Fires on the first rotation of a gesture. */
  onUse?(): void;
}
export interface Input {
  /** Moves accumulated since the last call; `held` is true while a drag or a touchpad swipe feeds this frame. */
  take(): { dx: number; dy: number; held: boolean };
  readonly dragging: boolean;
}

// Controls keep their own pointer behaviour (clicks).
const CONTROLS = "a, button, input, textarea, select, summary, label, nav, [contenteditable]";

export function createInput(o: InputOptions): Input {
  const opt = { signal: o.signal };
  let id = -1;
  let touch = false;
  let locked = false;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let sumX = 0;
  let sumY = 0;
  let pendX = 0;
  let pendY = 0;
  let wheelHeld = false;
  const out = { dx: 0, dy: 0, held: false };

  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    dragging = false;
  };
  addEventListener(
    "pointerdown",
    (e) => {
      if (id !== -1 || !o.canDrag() || !o.inRegion(e.clientX, e.clientY)) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      touch = e.pointerType === "touch";
      // A mouse drag over copy selects text; a touch drag never does, so only mouse skips the copy.
      if ((e.target as Element | null)?.closest?.(touch ? CONTROLS : `${CONTROLS}, .beat-copy`)) return;
      id = e.pointerId;
      o.onStart?.(e.clientX, e.clientY);
      locked = !touch;
      dragging = !touch;
      lastX = e.clientX;
      lastY = e.clientY;
      sumX = sumY = 0;
      if (!touch) {
        try {
          (e.target as Element).setPointerCapture(e.pointerId);
        } catch {
          /* the target went away */
        }
      }
    },
    opt,
  );
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!locked) {
        sumX += dx;
        sumY += dy;
        const axis = lockAxis(sumX, sumY);
        if (axis === null) return;
        if (axis === "y") {
          id = -1;
          return;
        }
        locked = dragging = true;
        pendX += sumX;
        o.onUse?.();
        return;
      }
      pendX += dx;
      if (!touch) pendY += dy;
      if (dx || dy) o.onUse?.();
    },
    { ...opt, passive: true },
  );
  addEventListener("pointerup", end, opt);
  addEventListener("pointercancel", end, opt);
  addEventListener("lostpointercapture", end, opt);
  // A drag that began on empty ground must not turn into a text selection.
  addEventListener("selectstart", (e) => dragging && e.preventDefault(), opt);
  addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      if (!o.canDrag() || !o.inRegion(e.clientX, e.clientY)) return;
      e.preventDefault();
      o.onStart?.(e.clientX, e.clientY);
      pendX -= e.deltaX;
      wheelHeld = true;
      o.onUse?.();
    },
    { ...opt, passive: false },
  );

  return {
    take() {
      out.dx = pendX;
      out.dy = pendY;
      out.held = dragging || wheelHeld;
      pendX = pendY = 0;
      wheelHeld = false;
      return out;
    },
    get dragging() {
      return dragging;
    },
  };
}
