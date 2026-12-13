import type { FormationId } from "../ids";
import type { BuildCtx, Formation, FormationDef } from "../types";
import { composite, GRID } from "./composite";
import { formations as mosaics } from "./mosaic";
import { formations as networks } from "./network";

// Focus 1 is the mosaic wall, 2 the network; both are reused unchanged so the pair stays in step with them.
const parts = [mosaics.mosaic!, networks.network!];
const view = { w: 7.6, h: 7.6, spin: 0, tilt: 0.12, pitch: 0, drag: false, swing: 0.3 };

const one = (k: number, n: number, ctx: BuildCtx): Formation => parts[k]!.build(n, ctx);

// Checkerboard like factory: mosaic top right, network bottom left (see shaders pivotOf).
function duoBuild(n: number, ctx: BuildCtx): Formation {
  const s = Math.min(GRID.w / 2 / view.w, GRID.h / 2 / view.h) * 0.95;
  return composite(n, [
    { build: (m) => one(0, m, ctx), x: GRID.w / 4, y: GRID.h / 4, s },
    { build: (m) => one(1, m, ctx), x: -GRID.w / 4, y: -GRID.h / 4, s },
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
