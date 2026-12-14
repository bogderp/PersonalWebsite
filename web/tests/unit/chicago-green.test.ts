import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formations, planToWorld } from "../../src/particles/formations/chicago";
import { ORIGIN, WM } from "../../src/particles/formations/chicago-frame";
import { GRANT, roadClear, roadSpan } from "../../src/particles/formations/chicago-green";
import { BIKES_LEVELS } from "../../src/particles/modes/bike";
import { MODE } from "../../src/particles/writer";

const bin = readFileSync(new URL("../../src/particles/data/chicago.bin", import.meta.url));
const data = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
const N = 32768;
const built = formations.chicago!.build(N, { seed: 7, data });
const mode = (i: number) => Math.floor(built.aux[i * 4 + 3]! + 1e-4);

describe("chicago park cover and Lakefront Trail", () => {
  it("puts green tints over Grant Park, west of the lake", () => {
    const [x0, , z0] = planToWorld(GRANT.w, GRANT.s, 0);
    const [x1, , z1] = planToWorld(900, GRANT.n, 0);
    let green = 0;
    for (let i = 0; i < N; i++) {
      if (mode(i) !== MODE.TINT || built.aux[i * 4 + 1]! < built.aux[i * 4]! * 2) continue;
      const [x, z] = [built.pos[i * 4]!, built.pos[i * 4 + 2]!];
      if (x > Math.min(x0, x1) && x < Math.max(x0, x1) && z > Math.min(z0, z1) && z < Math.max(z0, z1)) green++;
    }
    expect(green / N).toBeGreaterThan(0.03);
  });

  it("rides cyclists in both directions with rider, wheel and light points sharing one chord", () => {
    const bikes = [...Array(N).keys()].filter((i) => mode(i) === MODE.BIKE);
    expect(bikes.length).toBeGreaterThan(N * 0.003);
    const parts = new Set(bikes.map((i) => Math.round(built.aux[i * 4 + 1]! * 1e4)));
    expect([...parts].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const dirs = new Set(bikes.map((i) => Math.sign(built.aux[i * 4]!)));
    expect(dirs.size).toBe(2);
  });

  it("offers off, light and busy as shares of the built riders", () => {
    expect(BIKES_LEVELS).toEqual({ off: 0, light: 0.3, busy: 1 });
  });

  it("keeps tree canopies and lawns off every drawn road", () => {
    // The enlarged fountain's lawn ring (chicago.ts) is its own landmark.
    const park = (e: number, nn: number) => e > 300 && e < 880 && nn > -1500 && nn < -140 && Math.hypot(e - ORIGIN[0], nn - ORIGIN[1]) > 150;
    let trees = 0;
    for (let i = 0; i < N; i++) {
      if (mode(i) !== MODE.TINT || built.aux[i * 4 + 1]! < built.aux[i * 4]! * 2) continue;
      const [e, nn] = [built.pos[i * 4 + 2]! / WM + ORIGIN[0], built.pos[i * 4]! / WM + ORIGIN[1]];
      if (!park(e, nn)) continue;
      trees++;
      expect(roadClear(e, nn), `${e.toFixed(0)},${nn.toFixed(0)}`).toBeGreaterThan(-0.5);
    }
    expect(trees).toBeGreaterThan(100);
  });

  it("puts Michigan, Columbus and the drive at their OSM positions", () => {
    expect(roadSpan("michigan", -700)![0]).toBeGreaterThan(280);
    expect(roadSpan("michigan", -700)![0]).toBeLessThan(300);
    expect(roadSpan("columbus", -700)![1]).toBeGreaterThan(595);
    expect(roadSpan("lsd", -700)![0]).toBeGreaterThan(850);
    expect(roadSpan("lsd", -700)![1]).toBeLessThan(900);
    expect(roadClear(450, -985)).toBeLessThan(0);
  });
});
