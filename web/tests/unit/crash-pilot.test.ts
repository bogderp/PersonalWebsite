// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPilot, type Pilot } from "../../src/particles/pilot";
import { CRASH } from "../../src/particles/crash";
import { SKY_BOUNDS as B } from "../../src/particles/sky-protocol";
import type { V3 } from "../../src/particles/flight";

const M = { across: 1, up: 1, ground: 0, origin: [0, 0] as [number, number] };
let ac: AbortController;
let calm = false;

const key = (k: string, type = "keydown") => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

function rig() {
  ac = new AbortController();
  const p = createPilot(ac.signal, () => true);
  const eye: V3 = [0, 80, 0], aim: V3 = [0, 80, 10];
  const frame = (ms: number) => {
    for (let t = 0; t < ms; t += 16) p.pose(0.016, M, eye, aim);
  };
  for (const k of "fly") key(k);
  // Typed fly rides the route until the first flight input.
  key("w");
  key("w", "keyup");
  frame(100);
  return { p, frame };
}
const veil = () => document.querySelector<HTMLElement>("[data-crash]");
const hdgToCentre = (c: { e: number; n: number }) => (Math.atan2(600 - c.e, -600 - c.n) * 180) / Math.PI;

beforeEach(() => {
  calm = false;
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce") ? calm : q.includes("fine"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
});
afterEach(() => {
  ac.abort();
  document.body.innerHTML = "";
});

describe("pilot crash", () => {
  it("is refused when not flying", () => {
    ac = new AbortController();
    const p: Pilot = createPilot(ac.signal, () => true);
    expect(p.crash("n")).toBe(false);
  });

  it("goes down: craft null, boom ramps, veil goes black, keys ignored", () => {
    const { p, frame } = rig();
    expect(p.craft()).not.toBeNull();
    key("w");
    frame(300);
    expect(p.crash("w")).toBe(true);
    expect(p.craft()).toBeNull();
    expect(veil()!.getAttribute("aria-hidden")).toBe("true");
    frame(240);
    expect(p.boom()).toBeGreaterThan(0.5);
    expect(p.boom()).toBeLessThan(1);
    frame(400);
    expect(p.boom()).toBe(1);
    expect(veil()!.style.opacity).toBe("1");
    expect(veil()!.dataset.crash).toBe("down");
    frame(200);
    expect(p.craft()).toBeNull();
  });

  it("respawns at the given edge heading at the centre, then the autopilot ignores controls", () => {
    const { p, frame } = rig();
    expect(p.crash("e")).toBe(true);
    frame(CRASH.respawn + 40);
    const c = p.craft()!;
    expect(c).not.toBeNull();
    expect(c.e).toBeCloseTo(B.e[1] - B.soft - 300 + CRASH.autoV * 0.04 * Math.sin((c.hdg * Math.PI) / 180), 0);
    expect(c.h).toBe(CRASH.spawnH - 4);
    expect(c.hdg).toBeCloseTo(hdgToCentre(c), 0);
    expect(p.boom()).toBe(0);
    expect(veil()!.dataset.crash).toBe("auto");
    const start = { ...c };
    key("a");
    key("s");
    key("ArrowLeft");
    key("Shift");
    document.dispatchEvent(new MouseEvent("mousemove", { movementX: 400, movementY: 0 } as MouseEventInit));
    frame(1000);
    const c2 = p.craft()!;
    expect(c2.hdg).toBeCloseTo(start.hdg, 1);
    const along = (c2.e - start.e) * Math.sin((start.hdg * Math.PI) / 180) + (c2.n - start.n) * Math.cos((start.hdg * Math.PI) / 180);
    expect(along).toBeGreaterThan(CRASH.autoV * 0.8);
    expect(Math.hypot(c2.e - start.e, c2.n - start.n)).toBeLessThan(CRASH.autoV * 1.2);
  });

  it("clears the veil after the sequence and gives the controls back", () => {
    const { p, frame } = rig();
    p.crash("n");
    frame(CRASH.respawn + CRASH.fadeIn + 100);
    expect(veil()!.style.opacity).toBe("0");
    frame(CRASH.auto);
    expect(veil()).toBeNull();
    expect(document.body.textContent).not.toContain("Autopilot");
    const a = p.craft()!;
    key("ArrowRight");
    frame(500);
    expect(p.craft()!.hdg).not.toBeCloseTo(a.hdg, 0);
    expect(p.crash("n")).toBe(true);
  });

  it("Esc during the sequence releases and removes the veil", async () => {
    const { p, frame } = rig();
    p.crash("s");
    frame(CRASH.respawn / 2);
    key("Escape");
    frame(16);
    expect(p.craft()).toBeNull();
    expect(p.boom()).toBe(0);
    await new Promise((r) => setTimeout(r, 450));
    expect(veil()).toBeNull();
  });

  it("reduced motion: cut to black at once, no boom, short hold, no fade", () => {
    calm = true;
    const { p, frame } = rig();
    p.crash("w");
    frame(32);
    expect(veil()!.style.opacity).toBe("1");
    expect(p.boom()).toBe(0);
    frame(CRASH.calm + 40);
    expect(veil()!.style.opacity).toBe("0");
    expect(p.craft()).not.toBeNull();
  });
});
