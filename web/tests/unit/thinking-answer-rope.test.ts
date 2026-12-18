import { describe, expect, it } from "vitest";
import { ThinkingScene } from "../../src/particles/formations/thinking";

const scene = (backdrop: boolean) => {
  const s = new ThinkingScene(320 * 320, 7, backdrop);
  s.layout(1200, 700, 1);
  return s;
};

describe("answer rope", () => {
  it("leaves the orb to the left in backdrop mode", () => {
    const { from, to } = scene(true).answerRope();
    expect(from[0]).toBeLessThan(0);
    expect(to[0]).toBeLessThan(from[0]);
  });
  it("keeps running down when embedded", () => {
    const { from, to } = scene(false).answerRope();
    expect(from[0]).toBeCloseTo(0);
    expect(to[1]).toBeLessThan(from[1]);
  });
});
