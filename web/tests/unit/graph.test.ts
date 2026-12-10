import { describe, expect, it } from "vitest";
import { agentGraph, stageOf } from "../../src/lib/graph";

const base = { branches: 3, stages: 6, width: 1000, height: 400 };
const nums = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => Number(m[0]));

describe("agentGraph", () => {
  it.each(["horizontal", "vertical"] as const)("keeps every point inside the box (%s)", orientation => {
    const g = agentGraph({ ...base, orientation });
    const pts = [...g.nodes, ...g.stageMarks, ...g.branches.flatMap(b => [...b.commits, b.review])];
    pts.forEach(p => {
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(base.width);
      expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(base.height);
    });
    [g.trunk, ...g.branches.map(b => b.path)].forEach(d =>
      nums(d).forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(i % 2 ? base.height : base.width);
      }));
  });
  it("draws one path per branch with commits and a review dot", () => {
    const g = agentGraph({ ...base, orientation: "horizontal" });
    expect(g.branches).toHaveLength(3);
    g.branches.forEach(b => {
      expect(b.path.startsWith("M")).toBe(true);
      expect(b.commits.length).toBeGreaterThanOrEqual(2);
      expect(b.review).toHaveProperty("x");
    });
  });
  it("places one mark per stage in order along the trunk", () => {
    const h = agentGraph({ ...base, orientation: "horizontal" }).stageMarks;
    const v = agentGraph({ ...base, orientation: "vertical" }).stageMarks;
    expect(h.map(m => m.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(v).toHaveLength(6);
    h.slice(1).forEach((m, i) => expect(m.x).toBeGreaterThan(h[i]!.x));
    v.slice(1).forEach((m, i) => expect(m.y).toBeGreaterThan(v[i]!.y));
  });
  it("runs the trunk edge to edge", () => {
    const h = agentGraph({ ...base, orientation: "horizontal" }).trunk;
    expect(h.startsWith("M0,")).toBe(true);
    expect(nums(h).at(-2)).toBe(base.width);
    const v = agentGraph({ ...base, orientation: "vertical" }).trunk;
    expect(nums(v).at(-1)).toBe(base.height);
  });
  it("has one orchestrator, one task, one merge and one done node", () => {
    const g = agentGraph({ ...base, orientation: "horizontal" });
    for (const k of ["task", "orchestrator", "merge", "done"]) expect(g.nodes.filter(n => n.kind === k)).toHaveLength(1);
  });
  it("is deterministic", () =>
    expect(agentGraph({ ...base, orientation: "horizontal" })).toEqual(agentGraph({ ...base, orientation: "horizontal" })));
});

describe("stageOf", () => {
  const g = agentGraph({ branches: 3, stages: 6, orientation: "horizontal", width: 1200, height: 360 });
  it("assigns the task node to stage 1 and done to stage 6", () => {
    expect(stageOf(g.nodes.find(n => n.kind === "task")!, g.stageMarks, "horizontal")).toBe(1);
    expect(stageOf(g.nodes.find(n => n.kind === "done")!, g.stageMarks, "horizontal")).toBe(6);
  });
  it.each(["horizontal", "vertical"] as const)("puts every review dot in stage 4 (%s)", orientation => {
    const h = orientation === "horizontal";
    const v = agentGraph({ branches: 3, stages: 6, orientation, width: h ? 1200 : 360, height: h ? 360 : 900 });
    v.branches.forEach(b => expect(stageOf(b.review, v.stageMarks, orientation)).toBe(4));
  });
  it("never returns below 1 or above 6", () => {
    expect(stageOf({ x: 0, y: 0 }, g.stageMarks, "horizontal")).toBe(1);
    expect(stageOf({ x: 1200, y: 360 }, g.stageMarks, "horizontal")).toBe(6);
  });
});
