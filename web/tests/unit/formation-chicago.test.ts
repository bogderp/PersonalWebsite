import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildChicagoBin } from "../../scripts/build-chicago-data.mjs";
import {
  FLIGHT,
  FOUNTAIN,
  TOWER_PLAN,
  WHEEL_PLAN,
  GROUND_Y,
  TOWERS,
  VM,
  WM,
  decodeChicago,
  formations,
  planToWorld,
} from "../../src/particles/formations/chicago";
import { flightPose, lookAt, startFlight, type V3 } from "../../src/particles/flight";
import { mulberry } from "../../src/particles/rand";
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
    expect(Object.keys(real.cameras!).sort()).toEqual(["fly", "fountain", "overview", "park", "skyline"]);
  });

  it("anchors the fly-by landmarks on the packed outlines", () => {
    const we = plan.wheel.map((p) => p[0]!);
    const wn = plan.wheel.map((p) => p[1]!);
    expect(dist([...WHEEL_PLAN], [(Math.min(...we) + Math.max(...we)) / 2, (Math.min(...wn) + Math.max(...wn)) / 2])).toBeLessThan(1);
    expect(plan.pierBuildings).toHaveLength(9);
    for (const b of plan.pierBuildings) {
      const [e, n] = centroid(b) as [number, number];
      expect(e > 1400 && e < 2430 && n > 970 && n < 1170, `${e},${n} on the pier`).toBe(true);
    }
    TOWER_PLAN.forEach(([e, n, r], i) => {
      const c = centroid(plan.towers[i]!);
      expect(dist([e, n], c)).toBeLessThan(1);
      expect(Math.abs(r - Math.max(...plan.towers[i]!.map((p) => dist(p, c))))).toBeLessThan(1);
    });
    expect(FLIGHT.landmarks.map((l) => l.key).sort()).toEqual(["fountain", "hancock", "park", "trump", "wheel", "willis"]);
  });

  it("launches about 3.5% of points as staggered fireworks past the pier, in five tones and both shapes", () => {
    let fw = 0;
    const tones = new Set<number>();
    const kinds = new Set<string>();
    const phases = new Set<number>();
    for (let k = 0; k < N; k++) {
      if (Math.floor(built.aux[k * 4 + 3]! + 1e-4) !== MODE.FIREWORK) continue;
      fw++;
      const h = (built.pos[k * 4 + 3]! % 1) * 5;
      tones.add(Math.floor(h));
      kinds.add(h % 1 > 0.6 ? "trail" : h % 1 > 0.3 ? "willow" : "peony");
      phases.add(Math.round((built.aux[k * 4 + 3]! % 1) * 100));
      expect(built.pos[k * 4 + 2]! / WM + FOUNTAIN.center[0]!).toBeGreaterThan(Math.max(...plan.pier.map((p) => p[0]!)));
    }
    expect(fw / N).toBeGreaterThan(0.03);
    expect(fw / N).toBeLessThan(0.04);
    expect(tones.size).toBe(5);
    expect([...kinds].sort()).toEqual(["peony", "trail", "willow"]);
    expect(phases.size).toBeGreaterThanOrEqual(4);
  });

  it("keeps landmarks in frame on every flight frame, over the map and out of the towers", () => {
    // Desktop framing: 16:10, 35 deg vertical, the image centre shifted into the art region on the right.
    const f = 1 / Math.tan((35 * Math.PI) / 360);
    const aspect = 1.6;
    const lens = 0.48;
    const spec = real.flight!;
    const view = new Float32Array(16);
    const eye: V3 = [0, 0, 0];
    const aim: V3 = [0, 0, 0];
    const bad: string[] = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const fl = startFlight(spec, [0, 1.5, 28], [0, 0, 0], mulberry(seed));
      for (let t = 7; t < 240; t += 0.25) {
        flightPose(fl, t, eye, aim);
        lookAt(view, eye, aim, [0, 1, 0]);
        let seen = 0;
        for (const a of spec.anchors) {
          const vx = view[0]! * a[0] + view[4]! * a[1] + view[8]! * a[2] + view[12]!;
          const vy = view[1]! * a[0] + view[5]! * a[1] + view[9]! * a[2] + view[13]!;
          const w = -(view[2]! * a[0] + view[6]! * a[1] + view[10]! * a[2] + view[14]!);
          if (w < 0.5) continue;
          const x = (f / aspect) * (vx / w) + lens;
          const y = f * (vy / w);
          if (Math.abs(x) < 1 && Math.abs(y) < 1) seen++;
        }
        if (seen < 1) bad.push(`${seed}@${t} eye ${eye.map((v) => v.toFixed(2))} aim ${aim.map((v) => v.toFixed(2))}`);
        const [x0, x1, z0, z1] = spec.box;
        expect(eye[0] >= x0 - 1e-6 && eye[0] <= x1 + 1e-6 && eye[2] >= z0 - 1e-6 && eye[2] <= z1 + 1e-6, `${seed}@${t} ${eye} box ${spec.box}`).toBe(true);
        for (const [ox, oz, r, top] of spec.obstacles) if (eye[1] < top) expect(Math.hypot(eye[0] - ox, eye[2] - oz)).toBeGreaterThanOrEqual(r - 1e-6);
      }
    }
    expect(bad, "frames with no anchor in view").toEqual([]);
  });

  it("drives about 5% of points as two-way traffic on dry street segments", () => {
    let cars = 0;
    let fwd = 0;
    for (let k = 0; k < N; k++) {
      if (Math.floor(built.aux[k * 4 + 3]!) !== MODE.CAR) continue;
      cars++;
      const len = Math.hypot(built.aux[k * 4]!, built.aux[k * 4 + 2]!) / WM;
      expect(len).toBeGreaterThan(79);
      expect(len).toBeLessThan(241);
      expect(built.aux[k * 4 + 1]).toBe(0);
      if ((built.pos[k * 4 + 3]! % 1) < 0.5) fwd++;
    }
    expect(cars / N).toBeGreaterThan(0.045);
    expect(cars / N).toBeLessThan(0.055);
    expect(fwd / cars).toBeGreaterThan(0.4);
    expect(fwd / cars).toBeLessThan(0.6);
  });

  it("keeps the packed data in sync with its sources and within budget", () => {
    const src = JSON.parse(readFileSync(new URL("../../scripts/data/chicago-sources.json", import.meta.url), "utf8"));
    expect(Buffer.compare(buildChicagoBin(src), bin)).toBe(0);
    expect(gzipSync(bin).length).toBeLessThan(70 * 1024);
  });
});
