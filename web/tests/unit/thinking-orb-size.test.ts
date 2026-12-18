import { describe, expect, it } from "vitest";
import { ThinkingScene } from "../../src/particles/formations/thinking";

const lens = (backdrop: boolean, w: number, h: number) => {
  const s = new ThinkingScene(320 * 320, 7, backdrop);
  s.layout(w, h, 1);
  const { from } = s.answerRope();
  return Math.hypot(from[0], from[1]);
};

describe("orb size", () => {
  it("grows with width in backdrop mode and stays put on phones", () => {
    expect(lens(true, 1440, 900)).toBeGreaterThan(lens(true, 800, 900) * 1.2);
    expect(lens(true, 1920, 1080)).toBeGreaterThanOrEqual(lens(true, 1440, 900));
    expect(lens(true, 375, 700)).toBe(lens(false, 375, 700));
  });
  it("is unchanged embedded", () => {
    expect(lens(false, 1440, 480)).toBe(lens(false, 800, 480));
  });
});
