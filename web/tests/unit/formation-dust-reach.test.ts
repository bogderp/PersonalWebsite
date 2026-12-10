import { describe, expect, it, vi } from "vitest";
import type { FormationDef } from "../../src/particles/types";
import { formations as agents } from "../../src/particles/formations/agents";
import { formations as games } from "../../src/particles/formations/games";
import { formations as helix } from "../../src/particles/formations/helix";
import { formations as mosaic } from "../../src/particles/formations/mosaic";
import { formations as music } from "../../src/particles/formations/music";
import { formations as network } from "../../src/particles/formations/network";
import { formations as pillars } from "../../src/particles/formations/pillars";
import { formations as snowboard } from "../../src/particles/formations/snowboard";

// Records the points the shared sampler hands out, so geometry that happens to be dim never counts as dust.
const seen = vi.hoisted(() => ({ pts: [] as number[][] }));
vi.mock("../../src/particles/formations/dust", async (orig) => {
  const m = await orig<typeof import("../../src/particles/formations/dust")>();
  return {
    ...m,
    softDust: (...a: Parameters<typeof m.softDust>) => {
      const w = a[0];
      const from = w.i;
      m.softDust(...a);
      for (let i = from; i < w.i; i++) seen.pts.push([w.pos[i * 4]!, w.pos[i * 4 + 1]!, w.pos[i * 4 + 2]!]);
    },
    softPoint: (...a: Parameters<typeof m.softPoint>) => {
      const [x, y] = m.softPoint(...a);
      seen.pts.push([x, y, GAMES_DEPTH]); // games snaps depth itself, to at most this far behind the plane
      return [x, y] as [number, number];
    },
  };
});

const GAMES_DEPTH = 2.5;
const CAM_Z = 5 / Math.tan((35 * Math.PI) / 360); // engine: viewH 10, fov 35deg
const MAX_SCALE = 1.25; // director caps a formation's scale here
const CLEARANCE = 4; // world units a rotating particle must stay from the camera

const all: [string, FormationDef][] = Object.entries({
  ...agents, ...games, ...helix, ...mosaic, ...music, ...network, ...pillars, ...snowboard,
}).map(([id, def]) => [id, def as FormationDef]);
const rotating = all.filter(([, d]) => d.view.drag || d.view.spin > 0);

describe("rotating formations keep their dust away from the camera", () => {
  it("covers every formation that drags or spins", () => {
    expect(rotating.map(([id]) => id)).toEqual(
      expect.arrayContaining(["pillars", "music", "snowboard", "helix", "network", "network-web", "games", "agents"]),
    );
  });

  it.each(rotating)("%s: ambient dust stays within camZ minus clearance at the largest scale", (_id, def) => {
    const n = 40000;
    seen.pts.length = 0;
    def.build(n, { seed: 7 });
    expect(seen.pts.length).toBeGreaterThan(n * 0.04);
    const max = Math.max(...seen.pts.map(([x, y, z]) => Math.hypot(x!, y!, z!)));
    expect(max * MAX_SCALE).toBeLessThanOrEqual(CAM_Z - CLEARANCE);
  });
});
