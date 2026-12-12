import { describe, expect, it } from "vitest";
import { slowWindow } from "../../src/particles/slow-window";

const frames = (n: number, ms: number) => Array.from({ length: n }, () => ms);

describe("slowWindow", () => {
  it("slowWindow needs 60 frames or 1 s", () => {
    expect(slowWindow(frames(39, 25), 20)).toBe(false);
    expect(slowWindow(frames(40, 25), 20)).toBe(true);
    expect(slowWindow(frames(60, 25), 20)).toBe(true);
    expect(slowWindow(frames(14, 70), 20)).toBe(false);
    expect(slowWindow(frames(15, 70), 20)).toBe(true);
    expect(slowWindow(frames(60, 12), 20)).toBe(false);
  });
});
