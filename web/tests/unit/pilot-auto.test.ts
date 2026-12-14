// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPilot } from "../../src/particles/pilot";
import type { V3 } from "../../src/particles/flight";

const M = { across: 1, up: 1, ground: 0, origin: [0, 0] as [number, number] };
const SPEED = 20;
let ac: AbortController;

const key = (k: string, type = "keydown") => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes("fine"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
});
afterEach(() => {
  ac.abort();
  document.body.innerHTML = "";
});

// A route heading along +z at SPEED units/s.
function rig(speed = SPEED) {
  ac = new AbortController();
  const p = createPilot(ac.signal, () => true);
  const eye: V3 = [0, 80, 0], aim: V3 = [0, 80, 10];
  let t = 0;
  const frame = (s: number) => {
    for (let i = 0; i < Math.round(s / 0.016); i++) {
      t += 0.016;
      eye[2] = speed * t;
      aim[2] = speed * t + 10;
      if (!p.pose(0.016, M, eye, aim)) p.follow(0.016, M, eye, aim);
    }
  };
  for (const k of "fly") key(k);
  return { p, eye, frame };
}

describe("typed fly rides the route", () => {
  it("is not engaged and not shared until input", () => {
    const { p, frame } = rig();
    frame(1);
    expect(p.engaged()).toBe(false);
    expect(p.craft()).toBeNull();
  });

  it("hands over at the route's speed, with no step in position", () => {
    const { p, eye, frame } = rig();
    frame(1);
    const before = eye[2]!;
    key("w");
    expect(p.engaged()).toBe(true);
    const e0: V3 = [0, 0, 0], a0: V3 = [0, 0, 0];
    p.pose(0.016, M, e0, a0);
    expect(Math.abs(e0[2]! - before)).toBeLessThan(SPEED * 0.05);
    const z = e0[2]!;
    p.pose(0.016, M, e0, a0);
    expect(Math.abs((e0[2]! - z) / 0.016)).toBeGreaterThan(SPEED * 0.7);
  });

  it("hands over a dive at no more than boost speed, so the craft stays by the city", () => {
    const { p, frame } = rig(5000);
    frame(0.5);
    key("w");
    key("w", "keyup");
    const e0: V3 = [0, 0, 0], a0: V3 = [0, 0, 0];
    p.pose(0.016, M, e0, a0);
    const z = e0[2]!;
    p.pose(0.016, M, e0, a0);
    expect(Math.abs((e0[2]! - z) / 0.016)).toBeLessThanOrEqual(100);
  });

  it("n toggles names without taking control; flight keys do", () => {
    const { p, frame } = rig();
    frame(0.5);
    key("n");
    key("h");
    key("3");
    expect(p.engaged()).toBe(false);
    expect(p.names()).toBe(true);
    frame(0.5);
    expect(p.engaged()).toBe(false);
    key("ArrowLeft");
    expect(p.engaged()).toBe(true);
  });

  it("Escape drops out without easing back", () => {
    const { p, frame } = rig();
    frame(0.5);
    key("Escape");
    expect(p.engaged()).toBe(false);
    expect(p.pose(0.016, M, [0, 0, 0], [0, 0, 1])).toBe(false);
  });
});
