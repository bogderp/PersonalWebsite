import { describe, expect, it } from "vitest";
import { PITCH_MAX, PITCH_MIN, dragStep, lockAxis, type DragState } from "../../src/particles/input";

const rest: DragState = { yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 };
const HOLD = { dx: 0, dy: 0, held: true, idle: 0, swing: false };
const FREE = { dx: 0, dy: 0, held: false, idle: 0, swing: false };

function run(s: DragState, input: typeof FREE, seconds: number, hz: number): DragState {
  const dt = 1 / hz;
  for (let i = 0; i < Math.round(seconds * hz); i++) s = dragStep(s, input, dt);
  return s;
}

describe("lockAxis", () => {
  it("locks to x on a mostly horizontal first move", () => expect(lockAxis(8, 3)).toBe("x"));
  it("locks to y on a mostly vertical first move", () => expect(lockAxis(2, -9)).toBe("y"));
  it("waits until the move passes 6 px", () => expect(lockAxis(3, 4)).toBeNull());
});

describe("dragStep", () => {
  it("rotates yaw and pitch while held", () => {
    const s = dragStep(rest, { ...HOLD, dx: 100, dy: 40 }, 1 / 60);
    expect(s.yaw).toBeCloseTo(0.65, 5);
    expect(s.pitch).toBeCloseTo(0.18, 5);
  });

  it("pitch rubber-bands past its limits and springs back", () => {
    let s = rest;
    for (let i = 0; i < 40; i++) s = dragStep(s, { ...HOLD, dy: 20 }, 1 / 60);
    expect(s.pitch).toBeGreaterThan(PITCH_MAX);
    expect(s.pitch).toBeLessThanOrEqual(PITCH_MAX + 0.25 + 1e-9);
    let pulled = rest;
    for (let i = 0; i < 40; i++) pulled = dragStep(pulled, { ...HOLD, dy: -20 }, 1 / 60);
    expect(pulled.pitch).toBeLessThan(PITCH_MIN);
    expect(pulled.pitch).toBeGreaterThanOrEqual(PITCH_MIN - 0.25 - 1e-9);
    expect(Math.abs(run(s, FREE, 6, 60).pitch)).toBeLessThan(0.02);
  });

  it("inertia settles to the idle spin at 60, 120 and 240 Hz alike", () => {
    const start = { ...rest, yawVel: 3 };
    const [a, b, c] = [60, 120, 240].map((hz) => run(start, FREE, 2, hz));
    expect(Math.abs(a!.yaw - b!.yaw)).toBeLessThan(1e-3);
    expect(Math.abs(b!.yaw - c!.yaw)).toBeLessThan(1e-3);
    expect(Math.abs(run(start, FREE, 12, 60).yawVel)).toBeLessThan(1e-3);
  });

  it("a swing view eases the offset back to the swing", () => {
    const s = run({ ...rest, yaw: 1 }, { ...FREE, swing: true }, 8, 60);
    expect(Math.abs(s.yaw)).toBeLessThan(0.02);
  });

  it("holding cancels the idle spin so the shape follows the pointer", () => {
    const s = dragStep(rest, { ...HOLD, idle: 0.6 }, 0.5);
    expect(s.yaw).toBeCloseTo(-0.3, 5);
  });

  it("leaves state alone when dt is zero", () => {
    expect(dragStep({ ...rest, yaw: 2 }, FREE, 0).yaw).toBe(2);
  });
});
