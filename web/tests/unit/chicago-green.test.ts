import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formations, planToWorld } from "../../src/particles/formations/chicago";
import { GRANT } from "../../src/particles/formations/chicago-green";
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
});
