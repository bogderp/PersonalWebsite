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
  it("is registered with two focus models", () => {
    expect((FORMATIONS as Record<string, { focus?: number }>).factory?.focus).toBe(2);
  });
  it.each([1, 2])("focus %i is well formed and deterministic", async (k) => expectWellFormed(focused(await load(), k), N));
  it("duo grid is well formed", async () => expectWellFormed(focused(await load(), 1, "duo"), N));
  it("the two models differ", async () => {
    const def = await load();
    const a = shape(def.build(N, { focus: 1 })), b = shape(def.build(N, { focus: 2 }));
    expect(meanNearest(a, b)).toBeGreaterThanOrEqual(0.4);
    expect(meanNearest(b, a)).toBeGreaterThanOrEqual(0.4);
  });
  it.each([1, 2])("focus %i animates (lamps, flows, signals or moving cards)", async (k) => {
    const f = (await load()).build(N, { focus: k });
    const moving = Array.from({ length: N }, (_, i) => modeOf(f, i)).filter((m) => m === MODE.FLOW || m === MODE.SIGNAL || m === MODE.SEQUENCE);
    expect(moving.length).toBeGreaterThan(N * 0.04);
  });
});
