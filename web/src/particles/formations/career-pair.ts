import type { FormationId } from "../ids";
import type { BuildCtx, Formation, FormationDef } from "../types";
import { composite, GRID } from "./composite";
import { formations as mosaics } from "./mosaic";
import { recruitingBuild } from "./recruiting";

// Focus 1 is the mosaic wall (reused unchanged), 2 the recruiting model.
const parts = [mosaics.mosaic!, { build: recruitingBuild }];
const view = { w: 7.6, h: 7.6, spin: 0, tilt: 0.12, pitch: 0, drag: true, swing: 0.3 };

const one = (k: number, n: number, ctx: BuildCtx): Formation => parts[k]!.build(n, ctx);

// Checkerboard like factory: mosaic top right, recruiting bottom left (see shaders pivotOf).
function duoBuild(n: number, ctx: BuildCtx): Formation {
  const s = Math.min(GRID.w / 2 / view.w, GRID.h / 2 / view.h) * 0.95;
  return composite(n, [
    { build: (m) => one(0, m, ctx), x: GRID.w / 4, y: GRID.h / 4, s },
    // The recruiting model is sparser than the mosaic wall; a little larger evens their weight.
    { build: (m) => one(1, m, ctx), x: -GRID.w / 4, y: -GRID.h / 4, s: s * 1.15 },
  ]);
}

const careerPair: FormationDef = {
  // A flat wall reads wrong from behind, so both sway about the front instead of spinning.
  view,
  build(n, ctx) {
    if (ctx.group === "duo") return duoBuild(n, ctx);
    return one(Math.min(parts.length, Math.max(1, ctx.focus ?? 1)) - 1, n, ctx);
  },
};

export const formations: Partial<Record<FormationId, FormationDef>> = { "career-pair": careerPair };
