import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FOUNTAIN, GROUND_Y, VM, WM, formations } from "../../src/particles/formations/chicago";
import { L_RUN, L_SERVICES, L_TRACKS, arcs, headAt, stopsOn, timetable } from "../../src/particles/formations/chicago-l";
import { MODE } from "../../src/particles/writer";
import type { FormationDef } from "../../src/particles/types";

const bin = readFileSync(new URL("../../src/particles/data/chicago.bin", import.meta.url));
const data = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
const real = formations.chicago!;
const chicagoDef: FormationDef = { ...real, build: (n, ctx) => real.build(n, { ...ctx, data }) };
const N = 320 * 320;
const built = chicagoDef.build(N, { seed: 7 });
const mode = (k: number) => Math.floor(built.aux[k * 4 + 3]! + 1e-4);
const plan = (k: number) => [built.pos[k * 4 + 2]! / WM + FOUNTAIN.center[0]!, built.pos[k * 4]! / WM + FOUNTAIN.center[1]!, (built.pos[k * 4 + 1]! - GROUND_Y) / VM];
const segDist = (path: number[][], e: number, n: number) => {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ae, an] = path[i]!;
    const [be, bn] = path[i + 1]!;
    const [de, dn] = [be! - ae!, bn! - an!];
    const t = Math.max(0, Math.min(1, ((e - ae!) * de + (n - an!) * dn) / (de * de + dn * dn || 1)));
    best = Math.min(best, Math.hypot(e - ae! - t * de, n - an! - t * dn));
  }
  return best;
};

describe("chicago's elevated L", () => {
  it("joins every service's path up without gaps or doubling back", () => {
    for (const sv of L_SERVICES) {
      for (let i = 1; i < sv.path.length; i++) {
        const [a, b] = [sv.path[i - 1]!, sv.path[i]!];
        expect(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), sv.name).toBeLessThan(1000);
        if (i + 1 < sv.path.length) {
          const c = sv.path[i + 1]!;
          const dot = (b[0]! - a[0]!) * (c[0]! - b[0]!) + (b[1]! - a[1]!) * (c[1]! - b[1]!);
          expect(dot, `${sv.name} turns back at ${b}`).toBeGreaterThan(0);
        }
      }
      // Each starts and ends off the map's edge, so trains enter and leave out of sight.
      for (const p of [sv.path[0]!, sv.path.at(-1)!]) expect(Math.abs(p[1]!) > 1700 || p[0]! < -1700 || p[1]! < -2900, sv.name).toBe(true);
    }
  });

  it("stops each service at the Loop's stations and runs a monotonic timetable", () => {
    for (const sv of L_SERVICES) {
      const tt = timetable(sv);
      expect(stopsOn(sv.path).length, sv.name).toBeGreaterThanOrEqual(5);
      let last = -1;
      for (let t = 0; t <= tt.period; t += 0.5) {
        const a = headAt(tt, t);
        expect(a).toBeGreaterThanOrEqual(last - 1e-6);
        last = a;
      }
      expect(headAt(tt, tt.period)).toBeCloseTo(tt.length + tt.train, 3);
      // A believable pace: a few minutes round the Loop, not seconds.
      expect(tt.period / (tt.length / 1000)).toBeGreaterThan(60);
    }
  });

  it("draws the structure as girders over the tracks with bents down to the street", () => {
    let girder = 0;
    let bent = 0;
    for (let k = 0; k < N; k++) {
      if (mode(k) !== MODE.TINT) continue;
      const [e, n, h] = plan(k);
      const d = Math.min(...L_TRACKS.map((p) => segDist(p, e!, n!)));
      if (d > 8) continue;
      if (Math.abs(h! - L_RUN.deck) < 0.1) girder++;
      else if (h! > 0.5 && h! < L_RUN.deck) bent++;
    }
    expect(girder).toBeGreaterThan(N * 0.012);
    expect(bent).toBeGreaterThan(N * 0.01);
  });

  it("puts every train dot on a service, behind its head by at most a train length, on the tracks", () => {
    let dots = 0;
    for (let k = 0; k < N; k++) {
      if (mode(k) !== MODE.TRAIN) continue;
      dots++;
      const sv = L_SERVICES[built.aux[k * 4]!]!;
      expect(sv).toBeDefined();
      expect(built.aux[k * 4 + 1]).toBeGreaterThanOrEqual(0);
      expect(built.aux[k * 4 + 1]).toBeLessThan(1);
      expect(built.aux[k * 4 + 2]).toBeLessThanOrEqual(sv.cars * L_RUN.pitch);
      const [e, n] = plan(k);
      expect(segDist(sv.path, e!, n!)).toBeLessThan(1);
    }
    expect(dots / N).toBeGreaterThan(0.011);
    expect(dots / N).toBeLessThan(0.014);
  });

  it("keeps the L off far filler only: detail variants still leave its points in place", () => {
    const d = chicagoDef.build(N, { seed: 7, detail: [3] });
    for (let k = 0; k < N; k++) {
      if (mode(k) !== MODE.TRAIN) continue;
      expect(d.aux[k * 4 + 3]).toBe(built.aux[k * 4 + 3]);
      expect(d.pos[k * 4]).toBe(built.pos[k * 4]);
    }
    expect(arcs(L_TRACKS[0]!).at(-1)).toBeGreaterThan(3000);
  });
});
