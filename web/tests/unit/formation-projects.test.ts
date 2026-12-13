import { describe, expect, it } from "vitest";
import { FORMATIONS } from "../../src/particles/ids";
import { LOADERS } from "../../src/particles/registry";
import { MODE } from "../../src/particles/writer";
import type { Formation, FormationDef } from "../../src/particles/types";
import { expectWellFormed } from "./helpers/formation";

const N = 2048;
// Looked up by string so this file fails, rather than not compiling, before projects is registered.
const load = async (): Promise<FormationDef> => {
  const loader = (LOADERS as Record<string, () => Promise<{ formations: Record<string, FormationDef> }>>).projects;
  expect(loader, "projects is registered").toBeDefined();
  const def = (await loader!()).formations.projects;
  expect(def, "projects module exports it").toBeDefined();
  return def!;
};
const focused = (def: FormationDef, focus: number, group?: "trio" | "duo"): FormationDef => ({
  ...def,
  ...(group ? { view: { ...def.view, w: 16, h: 9 } } : {}),
  build: (n) => def.build(n, { seed: 7, focus, ...(group ? { group } : {}) }),
});
const modeOf = (f: Formation, i: number) => Math.floor(f.aux[i * 4 + 3]! + 1e-4);
const shape = (f: Formation) =>
  Array.from({ length: N }, (_, i) => i).filter((i) => modeOf(f, i) !== MODE.FIELD).map((i) => [f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!]);
const meanNearest = (a: number[][], b: number[][]) =>
  a.reduce((s, p) => s + Math.sqrt(Math.min(...b.map((q) => (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2))), 0) / a.length;

describe("projects", () => {
  it("is registered with five focus models", () => {
    expect((FORMATIONS as Record<string, { focus?: number }>).projects?.focus).toBe(5);
  });
  it.each([1, 2, 3, 4, 5])("focus %i is well formed, bounded and deterministic", async (k) => expectWellFormed(focused(await load(), k), N));
  it.each([2, 3, 4])("trio grid (variant focus %i) is well formed", async (k) => expectWellFormed(focused(await load(), k, "trio"), N));
  it.each([1, 2, 3, 4, 5])("focus %i puts at least 90% of the budget into the model, not dust", async (k) => {
    const f = (await load()).build(N, { focus: k });
    expect(f.pos).toHaveLength(N * 4);
    expect(shape(f).length).toBeGreaterThanOrEqual(N * 0.9);
  });
  it.each([[1, 2], [1, 3], [2, 3], [4, 5], [4, 1], [4, 2], [4, 3], [5, 1], [5, 2], [5, 3]] as const)("models %i and %i differ", async (i, j) => {
    const def = await load();
    const a = shape(def.build(N, { focus: i })), b = shape(def.build(N, { focus: j }));
    expect(meanNearest(a, b)).toBeGreaterThanOrEqual(0.4);
    expect(meanNearest(b, a)).toBeGreaterThanOrEqual(0.4);
  });
  it.each([1, 2, 3, 4, 5])("focus %i animates (signals or flows)", async (k) => {
    const f = (await load()).build(N, { focus: k });
    const moving = Array.from({ length: N }, (_, i) => modeOf(f, i)).filter((m) => m === MODE.FLOW || m === MODE.SHIMMER);
    expect(moving.length).toBeGreaterThan(N * 0.02);
  });
  it("duo grid is well formed and differs from the trio grid", async () => {
    const def = await load();
    expectWellFormed(focused(def, 4, "duo"), N);
    const duo = shape(def.build(N, { seed: 7, focus: 4, group: "duo" })), trio = shape(def.build(N, { seed: 7, focus: 2, group: "trio" }));
    expect(meanNearest(duo, trio)).toBeGreaterThanOrEqual(0.05);
  });
});
