import { describe, expect, it } from "vitest";
import { formations as city } from "../../src/particles/formations/city";
import { formations as budget } from "../../src/particles/formations/dot-budget";
import { formations as fleet } from "../../src/particles/formations/fleet";
import { FORK, fork } from "../../src/particles/formations/fork";
import { along, line } from "../../src/particles/formations/plot";
import { formations as ship } from "../../src/particles/formations/ship";
import { formations as sky } from "../../src/particles/formations/sky";
import type { FormationDef } from "../../src/particles/types";
import { MODE } from "../../src/particles/writer";

const N = 4096;
const box = (def: FormationDef) => {
  const f = def.build(N, {});
  let [x0, x1, y0, y1, lit] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  const reach = (x: number, y: number) => ([x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)]);
  for (let i = 0; i < N; i++) {
    if (Math.floor(f.pos[i * 4 + 3]!) / 15 < 0.25) continue;
    lit++;
    reach(f.pos[i * 4]!, f.pos[i * 4 + 1]!);
    if (Math.floor(f.aux[i * 4 + 3]! + 1e-4) === MODE.FLOW) reach(f.aux[i * 4]!, f.aux[i * 4 + 1]!);
  }
  return { x0, x1, y0, y1, lit };
};

describe("making-of formations", () => {
  it.each([
    ["fork", fork],
    ["dot-budget", budget["dot-budget"]],
    ["dot-budget-full", budget["dot-budget-full"]],
    ["city", city.city],
    ["sky", sky.sky],
    ["ship", ship.ship],
    ["fleet", fleet.fleet],
  ] as const)("%s keeps its lit dots inside the view box", (_, def) => {
    const b = box(def);
    expect(b.lit).toBeGreaterThan(N * 0.5);
    expect(Math.max(-b.x0, b.x1)).toBeLessThanOrEqual(def.view.w / 2);
    expect(Math.max(-b.y0, b.y1)).toBeLessThanOrEqual(def.view.h / 2);
  });

  it("every option the fork does not take merges into the chosen path", () => {
    const end = FORK.taken.at(-1)!;
    for (const arm of FORK.others) {
      const [x, y] = arm.at(-1)!;
      expect(y).toBeCloseTo(end[1], 6);
      expect(x).toBeLessThan(end[0]);
    }
  });

  it("spaces stations evenly along a polyline", () => {
    const pts = along([...line(0, 0, 1, 0, 0.5), [1, 1]], 0.25);
    expect(pts).toHaveLength(9);
    for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])).toBeCloseTo(0.25, 6);
  });
});
