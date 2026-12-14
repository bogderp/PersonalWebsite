import { describe, expect, it } from "vitest";
import { formations as budget } from "../../src/particles/formations/dot-budget";
import { fork } from "../../src/particles/formations/fork";
import type { FormationDef } from "../../src/particles/types";

const N = 4096;
const box = (def: FormationDef) => {
  const f = def.build(N, {});
  let [x0, x1, y0, y1, lit] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  for (let i = 0; i < N; i++) {
    const x = f.pos[i * 4]!, y = f.pos[i * 4 + 1]!;
    if (Math.floor(f.pos[i * 4 + 3]!) / 15 < 0.25) continue;
    lit++;
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  }
  return { x0, x1, y0, y1, lit };
};

describe("making-of formations", () => {
  it.each([
    ["fork", fork],
    ["dot-budget", budget["dot-budget"]],
    ["dot-budget-full", budget["dot-budget-full"]],
  ] as const)("%s keeps its lit dots inside the view box", (_, def) => {
    const b = box(def);
    expect(b.lit).toBeGreaterThan(N * 0.5);
    expect(Math.max(-b.x0, b.x1)).toBeLessThanOrEqual(def.view.w / 2);
    expect(Math.max(-b.y0, b.y1)).toBeLessThanOrEqual(def.view.h / 2);
  });
});
