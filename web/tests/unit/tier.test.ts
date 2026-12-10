import { describe, expect, it } from "vitest";
import { pickTier, stepDown } from "../../src/scenes/tier";

const frames = (n: number, ms: number) => Array.from({ length: n }, () => ms);

describe("tier", () => {
  it("starts low on save-data or two cores", () => {
    expect(pickTier({ dpr: 3, cores: 8, saveData: true, mobile: true })).toBe("low");
    expect(pickTier({ dpr: 2, cores: 2, saveData: false, mobile: true })).toBe("low");
  });
  it("starts phones at mid and desktops at high", () => {
    expect(pickTier({ dpr: 3, cores: 8, saveData: false, mobile: true })).toBe("mid");
    expect(pickTier({ dpr: 2, cores: 8, saveData: false, mobile: false })).toBe("high");
  });
  it("steps down once on slow frames and never below low", () => {
    expect(stepDown("high", frames(60, 25))).toBe("mid");
    expect(stepDown("mid", frames(60, 25))).toBe("low");
    expect(stepDown("low", frames(60, 25))).toBe("low");
    expect(stepDown("high", frames(60, 12))).toBe("high");
  });
  it("judges the last 60 frames by their median", () => {
    expect(stepDown("high", [...frames(40, 100), ...frames(60, 12)])).toBe("high");
    expect(stepDown("high", [...frames(10, 12), ...frames(40, 25), ...frames(10, 12)])).toBe("mid");
    expect(stepDown("high", frames(59, 25))).toBe("high");
  });
});
