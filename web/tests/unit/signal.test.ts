import { describe, expect, it } from "vitest";
import { mulberry32, samplesToPath, signalSamples, signalStream, stateSegments, stepPath } from "../../src/lib/signal";

describe("signal", () => {
  it("mulberry32 repeats per seed and stays in [0,1)", () => {
    const a = mulberry32(3), b = mulberry32(3);
    for (let i = 0; i < 20; i++) { const v = a(); expect(v).toBe(b()); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  it("is deterministic per seed", () => expect(signalSamples({ seed: 7, count: 50 })).toEqual(signalSamples({ seed: 7, count: 50 })));
  it("differs across seeds", () => expect(signalSamples({ seed: 7, count: 50 })).not.toEqual(signalSamples({ seed: 8, count: 50 })));
  it("stays within the amplitude", () => signalSamples({ seed: 1, count: 500, amplitude: 0.5 }).forEach(v => expect(Math.abs(v)).toBeLessThanOrEqual(0.5)));
  it("draws a path across the full width", () => {
    const d = samplesToPath(signalSamples({ seed: 1, count: 10 }), { width: 1600, height: 160 });
    expect(d.startsWith("M0,")).toBe(true);
    expect(d.match(/[ML]/g)).toHaveLength(10);
    expect(d).toMatch(/L1600,[\d.]+$/);
  });
  it("state segments tile 0 to 1 and include every state", () => {
    const s = stateSegments({ seed: 7, count: 24 });
    expect(s[0]!.start).toBe(0); expect(s.at(-1)!.end).toBe(1);
    s.slice(1).forEach((seg, i) => expect(seg.start).toBe(s[i]!.end));
    expect(new Set(s.map(x => x.state))).toEqual(new Set(["running", "idle", "down"]));
  });
  it("state segments are deterministic, merged, and mostly running", () => {
    for (const seed of [1, 2, 3, 7, 99]) {
      const s = stateSegments({ seed, count: 24 });
      expect(s).toEqual(stateSegments({ seed, count: 24 }));
      s.slice(1).forEach((seg, i) => expect(seg.state).not.toBe(s[i]!.state));
      const running = s.filter(x => x.state === "running").reduce((t, x) => t + x.end - x.start, 0);
      expect(running).toBeGreaterThanOrEqual(0.5);
      expect(new Set(s.map(x => x.state)).size).toBe(3);
    }
  });
  it("streams deterministically per seed", () => {
    const a = signalStream(5), b = signalStream(5);
    expect(Array.from({ length: 50 }, a)).toEqual(Array.from({ length: 50 }, b));
  });
  it("streams within the amplitude without jumps", () => {
    const s = signalStream(1, { amplitude: 0.8 }); let prev = s();
    for (let i = 0; i < 5000; i++) { const v = s(); expect(Math.abs(v)).toBeLessThanOrEqual(0.8); expect(Math.abs(v - prev)).toBeLessThanOrEqual(0.5); prev = v; }
  });
  it.each(Array.from({ length: 37 }, (_, i) => i + 4))("state segments keep running at half or more with every state (count %i)", (count) => {
    const s = stateSegments({ seed: 7, count });
    expect(s.filter((x) => x.state === "running").reduce((n, x) => n + x.end - x.start, 0)).toBeGreaterThanOrEqual(0.5);
    expect(new Set(s.map((x) => x.state)).size).toBe(3);
  });
  it("step path puts running high, idle middle, down low", () => {
    const d = stepPath([{ state: "running", start: 0, end: 0.5 }, { state: "down", start: 0.5, end: 1 }], { width: 100, height: 100 });
    expect(d).toBe("M0,20 L50,20 L50,85 L100,85");
  });
});
