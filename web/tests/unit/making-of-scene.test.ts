import { describe, expect, it } from "vitest";
import { pickActive } from "../../src/scenes/making-of";

const LINE = 400;
const BAND = 80;
// Section tops for a scroll offset: four sections 1000 px apart.
const tops = (y: number) => [0, 1000, 2000, 3000].map((t) => t - y);

describe("pickActive", () => {
  it("keeps the current section until the next one clearly crosses the line", () => {
    expect(pickActive(tops(650), 0, LINE, BAND)).toBe(0);
    expect(pickActive(tops(690), 0, LINE, BAND)).toBe(1);
  });

  it("does not flip back on a small scroll up near the boundary", () => {
    expect(pickActive(tops(610), 1, LINE, BAND)).toBe(1);
    expect(pickActive(tops(500), 1, LINE, BAND)).toBe(0);
  });

  it("jumps straight to the latest section on a fast scroll", () => {
    expect(pickActive(tops(2800), 0, LINE, BAND)).toBe(3);
  });

  it("falls back to the first section above every boundary", () => {
    expect(pickActive([500, 1500], 0, LINE, BAND)).toBe(0);
  });
});
