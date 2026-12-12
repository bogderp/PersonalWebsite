import { describe, expect, it } from "vitest";
import { formations as agentMods, pathPoint, STAGE_PATHS, STAGES } from "../../src/particles/formations/agents";
import { formations as pillarMods } from "../../src/particles/formations/pillars";
import { LOADERS } from "../../src/particles/registry";
import { MODE } from "../../src/particles/writer";
import type { FormationDef, Formation } from "../../src/particles/types";
import { expectWellFormed } from "./helpers/formation";

const N = 2048;
const agents = agentMods.agents!;
const paths = agentMods["agent-paths"]!;
const pillars = pillarMods.pillars!;
const withFocus = (def: FormationDef, focus?: number) => def.build(N, { seed: 1, ...(focus ? { focus } : {}) });
const focused = (def: FormationDef, focus?: number): FormationDef => ({
  ...def,
  build: (n) => def.build(n, { seed: 7, ...(focus ? { focus } : {}) }),
});
const modeOf = (f: Formation, i: number) => Math.floor(f.aux[i * 4 + 3]!);
const stagesAt = (f: Formation, i: number) => {
  const u = f.aux[i * 4 + 3]! % 1;
  const p = Array.from(f.pos.subarray(i * 4, i * 4 + 3));
  return STAGE_PATHS.filter((e) => Math.hypot(...pathPoint(e.a, e.b, u).map((v, c) => v - p[c]!)) < 0.01).map((e) => e.stage);
};

describe("agents", () => {
  it("is well formed", () => expectWellFormed(agents, N));
  it("has an ask camera that pulls back", () => expect(agents.cameras!.ask!.zoom).toBeLessThan(1));
  it("registry hands both ids the same module", async () => {
    const m = await LOADERS.agents();
    expect(m.formations.agents).toBe(agents);
    expect((await LOADERS["agent-paths"]()).formations["agent-paths"]).toBe(paths);
  });
});

describe("agent-paths", () => {
  it.each([undefined, 1, 2, 3, 4, 5, 6, 7, 8])("focus %s is well formed", (k) => expectWellFormed(focused(paths, k), N));
  it("keeps the agents node and dust points in place", () => {
    const a = withFocus(agents);
    const b = withFocus(paths, 4);
    let same = 0;
    for (let i = 0; i < N; i++) {
      if (modeOf(a, i) !== MODE.STATIC && modeOf(a, i) !== MODE.ORBIT) continue;
      same++;
      for (let c = 0; c < 3; c++) expect(b.pos[i * 4 + c]).toBe(a.pos[i * 4 + c]);
    }
    expect(same).toBeGreaterThan(N * 0.3);
  });
  // Focus 3 draws the console model instead of the graph.
  it.each([1, 2, 4, 5, 6, 7, 8])("focus %i lights only stages up to it, with u along the path", (k) => {
    const f = withFocus(paths, k);
    const lit = new Set<number>();
    let count = 0;
    for (let i = 0; i < N; i++) {
      if (modeOf(f, i) !== MODE.SEQUENCE) continue;
      count++;
      const hit = stagesAt(f, i);
      expect(
        hit.some((s) => s <= k),
        `lit point ${i} sits on a stage <= ${k} path at its u`,
      ).toBe(true);
      hit.forEach((s) => s <= k && lit.add(s));
    }
    expect(count).toBeGreaterThan(50);
    expect([...lit].sort()).toEqual(Array.from({ length: k }, (_, s) => s + 1));
  });
  it("later stages are dim and static", () => {
    const f = withFocus(paths, 2);
    const later = STAGE_PATHS.filter((e) => e.stage > 2);
    const onLater = (i: number) =>
      later.some((e) =>
        Array.from({ length: 101 }, (_, s) => pathPoint(e.a, e.b, s / 100)).some(
          (q) => Math.hypot(q[0] - f.pos[i * 4]!, q[1] - f.pos[i * 4 + 1]!, q[2] - f.pos[i * 4 + 2]!) < 0.02,
        ),
      );
    let dim = 0;
    for (let i = 0; i < N; i++) if (modeOf(f, i) === MODE.STATIC && Math.floor(f.pos[i * 4 + 3]!) <= 2 && onLater(i)) dim++;
    expect(dim).toBeGreaterThan(100);
  });
  it("without focus every stage cycles", () => {
    const f = withFocus(paths);
    const stages = new Set<number>();
    for (let i = 0; i < N; i++) if (modeOf(f, i) === MODE.SEQUENCE) stagesAt(f, i).forEach((s) => stages.add(s));
    expect(stages.size).toBe(STAGES);
  });
});

describe("pillars", () => {
  const pts = (k: number) => {
    const f = withFocus(pillars, k);
    const shape = Array.from({ length: N }, (_, i) => i).filter((i) => modeOf(f, i) !== MODE.FIELD);
    return shape.map((i) => [f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!]);
  };
  const meanNearest = (a: number[][], b: number[][]) => {
    let s = 0;
    for (const p of a) {
      let m = Infinity;
      for (const q of b) m = Math.min(m, (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2);
      s += Math.sqrt(m);
    }
    return s / a.length;
  };
  it.each([1, 2, 3])("focus %i is well formed and deterministic", (k) => expectWellFormed(focused(pillars, k), N));
  it.each([[1, 2], [1, 3], [2, 3]] as const)("shapes %i and %i differ", (i, j) => {
    const a = pts(i);
    const b = pts(j);
    expect(meanNearest(a, b)).toBeGreaterThanOrEqual(0.5);
    expect(meanNearest(b, a)).toBeGreaterThanOrEqual(0.5);
  });
});
