import { describe, expect, it } from "vitest";
import { FORMATIONS } from "../../src/particles/ids";
import { LOADERS } from "../../src/particles/registry";
import { MODE } from "../../src/particles/writer";
import type { Formation, FormationDef } from "../../src/particles/types";
import { expectWellFormed } from "./helpers/formation";

const N = 2048;
const load = async (): Promise<FormationDef> => {
  const def = (await LOADERS["factory" as keyof typeof LOADERS]()).formations["factory" as keyof typeof FORMATIONS];
  expect(def, "factory is registered").toBeDefined();
  return def!;
};
const focused = (def: FormationDef, focus: number, group?: "duo" | "trio"): FormationDef => ({
  ...def,
  ...(group ? { view: { ...def.view, w: 16, h: 9 } } : {}),
  build: (n) => def.build(n, { seed: 7, focus, ...(group ? { group } : {}) }),
});
const modeOf = (f: Formation, i: number) => Math.floor(f.aux[i * 4 + 3]! + 1e-4);
const shape = (f: Formation) =>
  Array.from({ length: N }, (_, i) => i).filter((i) => modeOf(f, i) !== MODE.FIELD).map((i) => [f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!]);
const meanNearest = (a: number[][], b: number[][]) =>
  a.reduce((s, p) => s + Math.sqrt(Math.min(...b.map((q) => (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2))), 0) / a.length;

describe("factory", () => {
  it("is registered with three focus models", () => {
    expect((FORMATIONS as Record<string, { focus?: number }>).factory?.focus).toBe(3);
  });
  it.each([1, 2, 3])("focus %i is well formed and deterministic", async (k) => expectWellFormed(focused(await load(), k), N));
  // Duo carries the beat's focus 1; trio carries the ?trio= variant 2..4 (see two-up.ts).
  it.each([["duo", 1], ["trio", 2], ["trio", 3], ["trio", 4]] as const)("%s grid (focus %i) is well formed", async (g, k) =>
    expectWellFormed(focused(await load(), k, g), N));
  it.each([[1, 2], [1, 3], [2, 3]] as const)("models %i and %i differ", async (i, j) => {
    const def = await load();
    const a = shape(def.build(N, { focus: i })), b = shape(def.build(N, { focus: j }));
    expect(meanNearest(a, b)).toBeGreaterThanOrEqual(0.4);
    expect(meanNearest(b, a)).toBeGreaterThanOrEqual(0.4);
  });
  it.each([1, 2, 3])("focus %i animates (lamps, flows, signals or moving cards)", async (k) => {
    const f = (await load()).build(N, { focus: k });
    const moving = Array.from({ length: N }, (_, i) => modeOf(f, i)).filter((m) => m === MODE.FLOW || m === MODE.SIGNAL || m === MODE.SEQUENCE);
    expect(moving.length).toBeGreaterThan(N * 0.04);
  });
});
