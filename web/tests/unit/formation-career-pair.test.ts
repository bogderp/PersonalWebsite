import { describe, expect, it } from "vitest";
import { FORMATIONS } from "../../src/particles/ids";
import { LOADERS } from "../../src/particles/registry";
import { MODE } from "../../src/particles/writer";
import type { Formation, FormationDef } from "../../src/particles/types";
import { formations as networks } from "../../src/particles/formations/network";
import { expectWellFormed } from "./helpers/formation";

const N = 2048;
const ID = "career-pair";
const load = async (): Promise<FormationDef> => {
  const def = (await LOADERS[ID as keyof typeof LOADERS]()).formations[ID as keyof typeof FORMATIONS];
  expect(def, `${ID} is registered`).toBeDefined();
  return def!;
};
const focused = (def: FormationDef, focus: number, group?: "duo"): FormationDef => ({
  ...def,
  ...(group ? { view: { ...def.view, w: 16, h: 9 } } : {}),
  build: (n) => def.build(n, { seed: 7, focus, ...(group ? { group } : {}) }),
});
const modeOf = (f: Formation, i: number) => Math.floor(f.aux[i * 4 + 3]! + 1e-4);
const shape = (f: Formation) =>
  Array.from({ length: N }, (_, i) => i).filter((i) => modeOf(f, i) !== MODE.FIELD).map((i) => [f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!]);
const meanNearest = (a: number[][], b: number[][]) =>
  a.reduce((s, p) => s + Math.sqrt(Math.min(...b.map((q) => (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2))), 0) / a.length;

describe(ID, () => {
  it("is registered with two focus models", () => {
    expect((FORMATIONS as Record<string, { focus?: number }>)[ID]?.focus).toBe(2);
  });
  it.each([1, 2])("focus %i is well formed and deterministic", async (k) => expectWellFormed(focused(await load(), k), N));
  it("duo grid is well formed", async () => expectWellFormed(focused(await load(), 1, "duo"), N));
  it("focus 1 is the mosaic wall and focus 2 a tile-free model", async () => {
    const def = await load();
    const tiles = (f: Formation) => Array.from({ length: N }, (_, i) => modeOf(f, i)).filter((m) => m === MODE.TILE).length;
    expect(tiles(def.build(N, { focus: 1 }))).toBeGreaterThan(N * 0.5);
    expect(tiles(def.build(N, { focus: 2 }))).toBe(0);
  });
  it("duo edges and tiles keep their aux anchor in the same cell as the point", async () => {
    const f = (await load()).build(N, { focus: 1, group: "duo" });
    let anchored = 0;
    for (let i = 0; i < N; i++) {
      const m = modeOf(f, i);
      if (m !== MODE.DRAW && m !== MODE.TILE) continue;
      anchored++;
      const d = Math.hypot(...[0, 1, 2].map((c) => f.pos[i * 4 + c]! - f.aux[i * 4 + c]!));
      if (m === MODE.TILE) expect(d, `tile ${i}`).toBeLessThan(1.5);
      else expect(Math.sign(f.pos[i * 4]!) === Math.sign(f.aux[i * 4]!), `edge ${i} stays in its cell`).toBe(true);
    }
    expect(anchored).toBeGreaterThan(N * 0.4);
  });
  it("focus 2 is its own model, not the network", async () => {
    const def = await load();
    const own = shape(def.build(N, { focus: 2 })), net = shape(networks.network!.build(N, { focus: 2 }));
    expect(meanNearest(own, net)).toBeGreaterThanOrEqual(0.15);
    expect(meanNearest(net, own)).toBeGreaterThanOrEqual(0.15);
  });
  it("focus 2 keeps most points in the model and animates them", async () => {
    const f = (await load()).build(N, { focus: 2 });
    const modes = Array.from({ length: N }, (_, i) => modeOf(f, i));
    expect(shape(f).length).toBeGreaterThan(N * 0.9);
    expect(modes.filter((m) => m === MODE.FLOW).length).toBeGreaterThan(N * 0.03);
    expect(modes.filter((m) => m === MODE.SHIMMER).length).toBeGreaterThan(N * 0.01);
  });
  it("the two models differ", async () => {
    const def = await load();
    const a = shape(def.build(N, { focus: 1 })), b = shape(def.build(N, { focus: 2 }));
    expect(meanNearest(a, b)).toBeGreaterThanOrEqual(0.2);
    expect(meanNearest(b, a)).toBeGreaterThanOrEqual(0.2);
  });
});
