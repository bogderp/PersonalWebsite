import { describe, expect, it } from "vitest";
import { substeps } from "../../src/particles/engine";

describe("substeps", () => {
  it.each([
    [1 / 240, 1, 1 / 240],
    [1 / 120, 1, 1 / 120],
    [1 / 60, 2, 1 / 120],
    [1 / 20, 3, 1 / 60],
  ])("splits dt %f into %i steps of %f", (dt, steps, h) => {
    expect(substeps(dt)).toEqual({ steps, h: expect.closeTo(h, 6) });
  });
  it("clamps a long gap to 1/20 s", () => {
    expect(substeps(30)).toEqual({ steps: 3, h: expect.closeTo(1 / 60, 6) });
  });
  it("takes no steps for a zero or negative dt", () => {
    expect(substeps(0)).toEqual({ steps: 0, h: 0 });
    expect(substeps(-1)).toEqual({ steps: 0, h: 0 });
  });
});
