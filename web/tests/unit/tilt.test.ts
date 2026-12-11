import { afterEach, describe, expect, it, vi } from "vitest";
import { createTilt, TILT_GAIN, TILT_MAX, TILT_STALE_MS, tiltSmooth, tiltTarget } from "../../src/particles/tilt";

const D = (Math.PI / 180) * TILT_GAIN;

describe("tiltTarget", () => {
  it("reads the entry pose as neutral at any angle", () => {
    expect(tiltTarget({ beta: 70, gamma: -12 }, { beta: 70, gamma: -12 })).toEqual({ yaw: 0, pitch: 0 });
  });
  it("maps degrees from the entry pose with gain", () => {
    const t = tiltTarget({ beta: 60, gamma: 0 }, { beta: 70, gamma: -10 });
    expect(t.pitch).toBeCloseTo(10 * D);
    expect(t.yaw).toBeCloseTo(-10 * D);
  });
  it("clamps large swings", () => {
    const t = tiltTarget({ beta: 0, gamma: 0 }, { beta: -80, gamma: 80 });
    expect(t.yaw).toBe(TILT_MAX);
    expect(t.pitch).toBe(-TILT_MAX);
  });
  it("wraps across the gamma seam", () => {
    expect(tiltTarget({ beta: 0, gamma: 89 }, { beta: 0, gamma: -89 }).yaw).toBeCloseTo(2 * D);
  });
});

describe("tiltSmooth", () => {
  it("eases toward the target without overshooting", () => {
    let c = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 5; i++) c = tiltSmooth(c, { yaw: 0.4, pitch: 0 }, 1 / 60);
    expect(c.yaw).toBeGreaterThan(0);
    expect(c.yaw).toBeLessThan(0.4);
    for (let i = 0; i < 300; i++) c = tiltSmooth(c, { yaw: 0.4, pitch: 0 }, 1 / 60);
    expect(c.yaw).toBeCloseTo(0.4, 3);
  });
});

describe("createTilt live", () => {
  afterEach(() => vi.unstubAllGlobals());
  const orient = (et: EventTarget) => et.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 10, gamma: 5 }));
  const setup = () => {
    const et = new EventTarget();
    vi.stubGlobal("addEventListener", et.addEventListener.bind(et));
    vi.stubGlobal("removeEventListener", et.removeEventListener.bind(et));
    const t = createTilt({ allowed: () => true });
    t.setActive(true);
    return { et, t };
  };

  it("is live only while orientation events keep arriving", () => {
    const { et, t } = setup();
    expect(t.live(performance.now())).toBe(false);
    orient(et);
    const at = performance.now();
    expect(t.live(at)).toBe(true);
    expect(t.live(at + TILT_STALE_MS + 1)).toBe(false);
  });
  it("drops out when the beat deactivates", () => {
    const { et, t } = setup();
    orient(et);
    t.setActive(false);
    expect(t.live(performance.now())).toBe(false);
  });
});

describe("createTilt permission", () => {
  afterEach(() => vi.unstubAllGlobals());
  const setup = (answer: () => Promise<string>) => {
    const et = new EventTarget();
    const ask = vi.fn(answer);
    vi.stubGlobal("addEventListener", et.addEventListener.bind(et));
    vi.stubGlobal("removeEventListener", et.removeEventListener.bind(et));
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission: ask });
    const t = createTilt({ allowed: () => true });
    t.setActive(true);
    const orient = () => et.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 1, gamma: 2 }));
    return { et, t, ask, orient };
  };

  it("needs no tap when access was granted on an earlier page", async () => {
    const { et, t, ask, orient } = setup(() => Promise.resolve("granted"));
    await Promise.resolve();
    orient();
    expect(t.live(performance.now())).toBe(true);
    et.dispatchEvent(new Event("touchend"));
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("asks again on the first tap when the silent ask is refused", async () => {
    const { et, ask } = setup(() => Promise.reject(new Error("gesture required")));
    await Promise.resolve();
    et.dispatchEvent(new Event("touchend"));
    et.dispatchEvent(new Event("click"));
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
