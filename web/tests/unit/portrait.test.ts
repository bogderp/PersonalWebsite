import { describe, expect, it } from "vitest";
import { viewFor } from "../../src/particles/scroll";
import type { FormationDef } from "../../src/particles/types";

const base = { w: 10, h: 6, spin: 0.1, tilt: 0, pitch: 0, drag: true, swing: 0 };
const def = (portrait?: Partial<typeof base>): FormationDef => ({
  build: () => ({ pos: new Float32Array(), aux: new Float32Array() }),
  view: base,
  ...(portrait ? { portrait } : {}),
});

describe("viewFor", () => {
  it("uses the landscape view by default", () => {
    expect(viewFor(def(), true)).toBe(base);
  });
  it("uses the landscape view in landscape even with an override", () => {
    expect(viewFor(def({ w: 6, h: 9 }), false)).toBe(base);
  });
  it("merges the portrait override over the base view", () => {
    expect(viewFor(def({ w: 6, h: 9 }), true)).toEqual({ ...base, w: 6, h: 9 });
  });
  it("returns the same object for repeat calls", () => {
    const d = def({ w: 6 });
    expect(viewFor(d, true)).toBe(viewFor(d, true));
  });
});
