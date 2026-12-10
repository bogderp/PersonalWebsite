import { describe, expect, it } from "vitest";
import { pickTier, slowWindow, stepDown } from "../../src/scenes/tier";

const frames = (n: number, ms: number) => Array.from({ length: n }, () => ms);

describe("tier", () => {
  it("starts low on save-data or two cores", () => {
    expect(pickTier({ cores: 8, saveData: true, mobile: true })).toBe("low");
    expect(pickTier({ cores: 2, saveData: false, mobile: true })).toBe("low");
  });
  it("starts phones at mid and desktops at high", () => {
    expect(pickTier({ cores: 8, saveData: false, mobile: true })).toBe("mid");
    expect(pickTier({ cores: 8, saveData: false, mobile: false })).toBe("high");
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
    expect(stepDown("high", [...frames(59, 12), 240])).toBe("high");
  });
  it("judges only the last 1 s when 60 frames would span longer", () => {
    expect(stepDown("mid", frames(15, 70))).toBe("low");
    expect(stepDown("high", [...frames(60, 12), ...frames(15, 70)])).toBe("mid");
  });
  it("waits for 60 frames or 1 s of frames before judging", () => {
    expect(stepDown("high", frames(39, 25))).toBe("high");
    expect(stepDown("mid", frames(14, 70))).toBe("mid");
  });
  it("slowWindow needs 60 frames or 1 s", () => {
    expect(slowWindow(frames(39, 25), 20)).toBe(false);
    expect(slowWindow(frames(40, 25), 20)).toBe(true);
    expect(slowWindow(frames(60, 25), 20)).toBe(true);
    expect(slowWindow(frames(14, 70), 20)).toBe(false);
    expect(slowWindow(frames(15, 70), 20)).toBe(true);
    expect(slowWindow(frames(60, 12), 20)).toBe(false);
  });
});
