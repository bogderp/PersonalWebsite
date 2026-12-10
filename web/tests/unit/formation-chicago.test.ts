import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildChicagoBin } from "../../scripts/build-chicago-data.mjs";
import {
  FOUNTAIN,
  GROUND_Y,
  TOWERS,
  VM,
  WM,
  decodeChicago,
  formations,
  planToWorld,
} from "../../src/particles/formations/chicago";
import { MODE } from "../../src/particles/writer";
import type { FormationDef } from "../../src/particles/types";
import { expectWellFormed } from "./helpers/formation";

const bin = readFileSync(new URL("../../src/particles/data/chicago.bin", import.meta.url));
const data = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
const real = formations.chicago!;
const chicagoDef: FormationDef = { ...real, build: (n, ctx) => real.build(n, { ...ctx, data }) };
const plan = decodeChicago(data);
const N = 16384;
const built = chicagoDef.build(N, { seed: 7 });

const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
const nearest = (pts: number[][], p: number[]) => Math.min(...pts.map((q) => dist(q, p)));
const centroid = (pts: number[][]) => [
  pts.reduce((s, p) => s + p[0]!, 0) / pts.length,
  pts.reduce((s, p) => s + p[1]!, 0) / pts.length,
];

describe("chicago formation", () => {
  it("is well formed and deterministic", () => expectWellFormed(chicagoDef, 8192));

  it("has exactly the ten cited towers, tallest first, at their cited heights", () => {
    expect(TOWERS).toHaveLength(10);
    const h = TOWERS.map((t) => t.pinnacleM);
    expect(h).toEqual([...h].sort((a, b) => b - a));
    expect(h).toEqual([527, 457, 423, 365, 346, 307, 303, 293, 278, 273]);
    TOWERS.forEach((t, i) => {
      const [e, n] = centroid(plan.towers[i]!) as [number, number];
      const [cx, , cz] = planToWorld(e, n, 0);
      let top = -Infinity;
      for (let k = 0; k < N; k++) {
        if (Math.hypot(built.pos[k * 4]! - cx, built.pos[k * 4 + 2]! - cz) < 30 * WM) top = Math.max(top, built.pos[k * 4 + 1]!);
      }
      const metres = (top - GROUND_Y) / VM;
      expect(Math.abs(metres - t.pinnacleM) / t.pinnacleM, `${t.name} reaches ${metres.toFixed(1)} m`).toBeLessThan(0.01);
    });
  });

  it("places the river with a main stem and both branch starts", () => {
    expect(plan.river).toHaveLength(3);
    const [main, north, south] = plan.river as [number[][], number[][], number[][]];
    expect(nearest(main, north[0]!)).toBeLessThan(50);
    expect(nearest(main, south[0]!)).toBeLessThan(50);
    expect(north.at(-1)![1]).toBeGreaterThan(north[0]![1]!);
    expect(south.at(-1)![1]).toBeLessThan(south[0]![1]!);
  });

  it("puts the fountain in Grant Park east of Michigan Avenue and south of the river", () => {
    const f = centroid(plan.fountain);
    const MICHIGAN_E = 100 * 2.012;
    expect(f[0]).toBeGreaterThan(MICHIGAN_E);
    expect(f[1]).toBeLessThan(Math.min(...plan.river[0]!.map((p) => p[1]!)));
    expect(dist(f, FOUNTAIN.center)).toBeLessThan(5);
  });

  it("models three basins and four sea-horse clusters", () => {
    expect(FOUNTAIN.basins).toHaveLength(3);
    const r = FOUNTAIN.basins.map((b) => b.r);
    const y = FOUNTAIN.basins.map((b) => b.y);
    expect(r).toEqual([...r].sort((a, b) => b - a));
    expect(y).toEqual([...y].sort((a, b) => a - b));
    expect(FOUNTAIN.seahorses).toHaveLength(4);
    const a = FOUNTAIN.seahorses.map((s) => s.angle).sort((p, q) => p - q);
    for (let i = 0; i < 4; i++) expect(a[(i + 1) % 4]! - a[i]! + (i === 3 ? 2 * Math.PI : 0)).toBeCloseTo(Math.PI / 2, 6);
    let water = 0;
    for (let k = 0; k < N; k++) if (Math.floor(built.aux[k * 4 + 3]!) === MODE.FOUNTAIN) water++;
    expect(water / N).toBeGreaterThan(0.06);
  });

  it("keeps Navy Pier on the shoreline east of the river mouth", () => {
    const mouth = Math.max(...plan.river[0]!.map((p) => p[0]!));
    const pier = plan.pier;
    expect(centroid(pier)[0]).toBeGreaterThan(mouth - 150);
    expect(Math.max(...pier.map((p) => p[0]!))).toBeGreaterThan(mouth);
    expect(nearest(plan.shore, pier.reduce((a, p) => (p[0]! < a[0]! ? p : a)))).toBeLessThan(80);
    expect(centroid(pier)[1]).toBeGreaterThan(plan.river[0]![0]![1]!);
  });

  it("default view looks west from the lake", () => {
    expect(real.view.spin).toBe(0);
    // camera sits on +z; the lake (east) must be nearer to it than the river's west end
    const lake = planToWorld(plan.shore[0]![0]! + 600, plan.shore[0]![1]!, 0);
    const west = planToWorld(Math.min(...plan.river[1]!.map((p) => p[0]!)), plan.river[1]![0]![1]!, 0);
    expect(lake[2]).toBeGreaterThan(west[2]);
    for (const c of Object.values(real.cameras!)) expect(Math.abs(c.yaw)).toBeLessThan(Math.PI / 2 + 0.01);
    expect(Object.keys(real.cameras!).sort()).toEqual(["fountain", "overview", "park", "skyline"]);
  });

  it("keeps the packed data in sync with its sources and within budget", () => {
    const src = JSON.parse(readFileSync(new URL("../../scripts/data/chicago-sources.json", import.meta.url), "utf8"));
    expect(Buffer.compare(buildChicagoBin(src), bin)).toBe(0);
    expect(gzipSync(bin).length).toBeLessThan(70 * 1024);
  });
});
