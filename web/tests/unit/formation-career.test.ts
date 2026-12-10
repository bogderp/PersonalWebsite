import { describe, expect, it } from "vitest";
import { formations as helix } from "../../src/particles/formations/helix";
import { formations as mosaic } from "../../src/particles/formations/mosaic";
import { formations as network } from "../../src/particles/formations/network";
import type { FormationId } from "../../src/particles/ids";
import type { Formation, FormationDef } from "../../src/particles/types";
import { expectWellFormed } from "./helpers/formation";

const N = 4096;
const all = { ...helix, ...network, ...mosaic };
const def = (id: FormationId): FormationDef => all[id]!;
const build = (id: FormationId): Formation => def(id).build(N, { seed: 7 });
const modeOf = (f: Formation, i: number) => Math.floor(f.aux[i * 4 + 3]! + 1e-4);
const count = (f: Formation, mode: number) => {
  let c = 0;
  for (let i = 0; i < N; i++) if (modeOf(f, i) === mode) c++;
  return c;
};
const extent = (f: Formation) => {
  let best = 0;
  for (let c = 0; c < 3; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < N; i++) {
      const v = f.pos[i * 4 + c]!;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    best = Math.max(best, hi - lo);
  }
  return best;
};

describe("career formations", () => {
  const ids: FormationId[] = ["helix", "helix-unwind", "network", "network-web", "mosaic", "mosaic-streams"];
  for (const id of ids) it(`${id} is well formed and deterministic at 4096`, () => expectWellFormed(def(id), N));

  it("helix-unwind packs its points into at least 8 columns", () => {
    const f = build("helix-unwind");
    const bins = new Array<number>(80).fill(0);
    for (let i = 0; i < N; i++) {
      const b = Math.floor((f.pos[i * 4]! + 4) / 0.1);
      if (b >= 0 && b < 80) bins[b]!++;
    }
    let columns = 0;
    let inRun = false;
    for (const c of bins) {
      const hot = c > N * 0.015;
      if (hot && !inRun) columns++;
      inRun = hot;
    }
    expect(columns).toBeGreaterThanOrEqual(8);
  });

  it("network-web spreads wider than network with twice the edge particles", () => {
    const a = build("network");
    const b = build("network-web");
    expect(extent(b)).toBeGreaterThanOrEqual(extent(a) * 1.4);
    expect(count(b, 2)).toBeGreaterThanOrEqual(count(a, 2) * 2);
  });

  it("mosaic-streams has at least 30% FLOW points and mosaic has none", () => {
    expect(count(build("mosaic-streams"), 1)).toBeGreaterThanOrEqual(N * 0.3);
    expect(count(build("mosaic"), 1)).toBe(0);
  });
});
