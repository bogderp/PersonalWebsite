import { describe, expect, it } from "vitest";
import { LEVELS, nextLevel, startQuality } from "../../src/particles/quality";

const frames = (n: number, ms: number) => Array.from({ length: n }, () => ms);
const base = { software: false, saveData: false, cores: 8, small: false, coarse: false };

describe("quality", () => {
  it("has five levels from full to 40 %", () => {
    expect(LEVELS).toEqual([
      { dpr: 3, frac: 1 },
      { dpr: 1.5, frac: 1 },
      { dpr: 1.25, frac: 0.75 },
      { dpr: 1, frac: 0.55 },
      { dpr: 1, frac: 0.4 },
    ]);
  });
  it("starts software GL at the lowest level", () => {
    expect(startQuality({ ...base, software: true })).toEqual({ size: 192, level: 4, maxDpr: 1 });
  });
  it("starts roomy desktops at 512², other desktops and phones at 320²", () => {
    expect(startQuality(base)).toEqual({ size: 512, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, cores: 4 })).toEqual({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, memory: 4 })).toEqual({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620, D3D11)" })).toEqual({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max)" }).size).toBe(512);
    expect(startQuality({ ...base, pin: 320 }).size).toBe(320);
    expect(startQuality({ ...base, small: true })).toEqual({ size: 320, level: 0, maxDpr: 3 });
    expect(startQuality({ ...base, coarse: true })).toEqual({ size: 320, level: 0, maxDpr: 3 });
    expect(startQuality({ ...base, saveData: true })).toEqual({ size: 192, level: 4, maxDpr: 1 });
    expect(startQuality({ ...base, cores: 2 })).toEqual({ size: 192, level: 4, maxDpr: 1 });
  });
  it("steps down one level on a slow window and never up", () => {
    expect(nextLevel(0, frames(60, 25), 16.7)).toBe(1);
    expect(nextLevel(2, frames(60, 8), 8.3)).toBe(2);
    expect(nextLevel(4, frames(60, 25), 16.7)).toBe(4);
  });
  it("ignores a single long gap", () => {
    expect(nextLevel(1, [5000, ...frames(10, 8)], 8.3)).toBe(1);
  });
});
