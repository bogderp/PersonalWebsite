export type Pt = { x: number; y: number };
type Orientation = "horizontal" | "vertical";

const r1 = (n: number) => Math.round(n * 10) / 10;

export function stageOf(p: Pt, marks: { n: number; x: number; y: number }[], orientation: Orientation): number {
  const axis = orientation === "horizontal" ? "x" : "y";
  let n = 1;
  for (const m of marks) if (m[axis] <= p[axis] + 0.5) n = Math.max(n, m.n);
  return n;
}

export function agentGraph(o: { branches: number; stages: number; orientation: Orientation; width: number; height: number }) {
  const { branches, stages, orientation, width, height } = o;
  const horiz = orientation === "horizontal";
  const along = horiz ? width : height;
  const across = horiz ? height : width;
  // a runs along the trunk, c across it; vertical swaps the axes.
  const pt = (a: number, c: number): Pt => (horiz ? { x: r1(a), y: r1(c) } : { x: r1(c), y: r1(a) });
  const s = (p: Pt) => `${p.x},${p.y}`;

  const trunkC = across * 0.5;
  const A = { task: 0.04, orch: 0.14, fan: 0.2, review: 0.7, merge: 0.8, done: 0.94 };
  const at = (f: number) => f * along;

  const trunk = `M${s(pt(0, trunkC))} L${s(pt(along, trunkC))}`;

  const out = Array.from({ length: branches }, (_, i) => {
    const laneC = (across * (i + 1)) / (branches + 1);
    const from = pt(at(A.orch), trunkC);
    const lane = pt(at(A.fan), laneC);
    const review = pt(at(A.review), laneC);
    const merge = pt(at(A.merge), trunkC);
    const k = (A.fan - A.orch) * along * 0.5;
    const k2 = (A.merge - A.review) * along * 0.5;
    const path =
      `M${s(from)} C${s(pt(at(A.orch) + k, trunkC))} ${s(pt(at(A.fan) - k, laneC))} ${s(lane)}` +
      ` L${s(review)} C${s(pt(at(A.review) + k2, laneC))} ${s(pt(at(A.merge) - k2, trunkC))} ${s(merge)}`;
    const span = A.review - A.fan;
    const commits = [1 / 3, 2 / 3].map((t) => pt(at(A.fan + span * t), laneC));
    return { path, commits, review };
  });

  const nodes = [
    { kind: "task" as const, ...pt(at(A.task), trunkC) },
    { kind: "orchestrator" as const, ...pt(at(A.orch), trunkC) },
    { kind: "merge" as const, ...pt(at(A.merge), trunkC) },
    { kind: "done" as const, ...pt(at(A.done), trunkC) },
  ];

  const anchors = [A.task, A.orch, A.fan, A.review, A.merge, A.done];
  const fracs =
    stages === anchors.length
      ? anchors
      : Array.from({ length: stages }, (_, i) => A.task + ((A.done - A.task) * i) / Math.max(1, stages - 1));
  const stageMarks = fracs.map((f, i) => ({ n: i + 1, ...pt(at(f), trunkC) }));

  return { trunk, branches: out, nodes, stageMarks };
}
