import { readFileSync } from "node:fs";
import { SKY_COPIES } from "../../src/particles/sky-protocol";
import { gzipSync } from "node:zlib";
import { FW_SLOTS, FW_TRAIL } from "../../src/particles/fireworks";
import { describe, expect, it } from "vitest";
import { buildChicagoBin } from "../../scripts/build-chicago-data.mjs";
import {
  FLIGHT,
  FOUNTAIN,
  HELI,
  HELI_ALT_M,
  HELI_LOOP,
  LOOP_EW,
  LOOP_NS,
  FW_BURSTS,
  POI_PLAN,
  SOLIDS,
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
import { heliPose } from "../../src/particles/heli-path";
import { TAIL, TAIL_U, tailHubOffset } from "../../src/particles/heli-tail";
import { heli } from "../../src/particles/modes/heli";
import { fountain } from "../../src/particles/modes/fountain";
import { WHEEL_TURN_S } from "../../src/particles/modes/rotate";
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

  it("hovers a helicopter over the city whose rotor points carry the spin phase", () => {
    const k = [...Array(N).keys()].filter((i) => Math.floor(built.aux[i * 4 + 3]! + 1e-4) === MODE.HELI);
    expect(k.length).toBeGreaterThan(N * 0.003);
    const start = heliPose(HELI_LOOP, 0);
    const [hx, hy, hz] = planToWorld(start.e, start.n, start.h);
    for (const i of k) {
      expect(Math.hypot(built.pos[i * 4]! - hx, built.pos[i * 4 + 2]! - hz)).toBeLessThan(25 * HELI.scale * WM);
      expect(Math.abs(built.pos[i * 4 + 1]! - hy)).toBeLessThan(10 * HELI.scale * VM);
    }
    expect(k.some((i) => built.aux[i * 4 + 3]! % 1 >= 0.5)).toBe(true);
    expect(FLIGHT.heli?.loop).toBe(HELI_LOOP);
    expect(HELI_LOOP.h).toBe(HELI_ALT_M);
  });

  it("bakes the tail rotor as a disc of tagged points around the tail hub, with the shader's offset matching", () => {
    const tail = [...Array(N).keys()].filter((i) => {
      const u = built.aux[i * 4 + 3]! % 1;
      return Math.floor(built.aux[i * 4 + 3]! + 1e-4) === MODE.HELI && u >= TAIL_U.lo && u < TAIL_U.hi;
    });
    expect(tail.length).toBeGreaterThan(10);
    const off = tailHubOffset();
    const rad = TAIL.r * HELI.scale * WM;
    const rel = tail.map((i) => [0, 1, 2].map((a) => built.pos[i * 4 + a]! - built.aux[i * 4 + a]!));
    const ctr = [0, 1, 2].map((a) => (Math.min(...rel.map((p) => p[a]!)) + Math.max(...rel.map((p) => p[a]!))) / 2);
    for (const a of [0, 1, 2]) expect(Math.abs(ctr[a]! - off[a]!)).toBeLessThan(0.2 * rad);
    for (const [i, p] of tail.map((t, j) => [t, rel[j]!] as const)) {
      expect(Math.abs(p[2]! - off[2]!)).toBeLessThan(0.1 * rad);
      const d = Math.hypot(p[0]! - off[0]!, p[1]! - off[1]!);
      expect(d).toBeLessThanOrEqual(rad * 1.001);
      if (built.aux[i * 4 + 3]! % 1 >= TAIL_U.rim) expect(d).toBeCloseTo(rad, 5);
    }
    expect(heli).toContain(`vec3(${off.map((v) => v.toFixed(6)).join(", ")})`);
  });

  it("bakes three peer helicopter copies at the lap start, each with spinning rotor points", () => {
    const start = heliPose(HELI_LOOP, 0);
    const [hx, hy, hz] = planToWorld(start.e, start.n, start.h);
    for (let c = 0; c < SKY_COPIES; c++) {
      const m = MODE.HELI_PEER + c;
      const k = [...Array(N).keys()].filter((i) => Math.floor(built.aux[i * 4 + 3]! + 1e-4) === m);
      expect(k.length).toBeGreaterThan(0);
      for (const i of k) {
        expect(Math.abs(built.aux[i * 4]! - hx)).toBeLessThan(1e-3);
        expect(Math.abs(built.aux[i * 4 + 1]! - hy)).toBeLessThan(1e-3);
        expect(Math.abs(built.aux[i * 4 + 2]! - hz)).toBeLessThan(1e-3);
      }
      expect(k.some((i) => built.aux[i * 4 + 3]! % 1 >= 0.5)).toBe(true);
    }
  });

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

  it("draws the fountain's three tiers, 150 ft central jet and four sea-horse groups in the point set", () => {
    // Real metres about the fountain: tiers 103/60/24 ft across, enlarged FOUNTAIN.X in plan and height alike.
    const X = FOUNTAIN.X;
    const m = (k: number) => Math.floor(built.aux[k * 4 + 3]! + 1e-4);
    const local = (k: number) => {
      const e = built.pos[k * 4 + 2]! / WM / X;
      const n = built.pos[k * 4]! / WM / X;
      return { e, n, rad: Math.hypot(e, n), z: (built.pos[k * 4 + 1]! - GROUND_Y) / WM / X };
    };
    const tiers = [
      { r: 31.4 / 2, z: 2.4 },
      { r: 18.3 / 2, z: 4.9 },
      { r: 7.3 / 2, z: 7.6 },
    ];
    for (const [i, t] of tiers.entries()) {
      let rim = 0;
      for (let k = 0; k < N; k++) {
        const p = local(k);
        if (m(k) !== MODE.FOUNTAIN && Math.abs(p.rad - t.r) < 0.5 && Math.abs(p.z - t.z) < 0.4) rim++;
      }
      expect(rim, `tier ${i + 1} rim`).toBeGreaterThan(25);
    }
    let jet = 0;
    for (let k = 0; k < N; k++) {
      if (m(k) !== MODE.FOUNTAIN) continue;
      const p = local(k);
      const peak = p.z + built.aux[k * 4 + 1]! ** 2 / 12 / WM / X;
      if (p.rad < 1 && peak > 0.8 * 45.7 && peak < 1.05 * 45.7) jet++;
    }
    expect(jet, "central jet near 150 ft").toBeGreaterThan(50);
    for (const s of FOUNTAIN.seahorses) {
      const zs: number[] = [];
      for (let k = 0; k < N; k++) {
        const p = local(k);
        const d = Math.hypot(p.e - Math.cos(s.angle) * s.r, p.n - Math.sin(s.angle) * s.r);
        if (m(k) === MODE.TINT && d < 5 && p.z > 0.6) zs.push(p.z);
      }
      expect(zs.length, `sea horses at ${s.angle.toFixed(2)}`).toBeGreaterThan(25);
      expect(Math.max(...zs), "rearing heads").toBeGreaterThan(2.8);
    }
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
    expect(FLIGHT.landmarks.map((l) => l.key).sort()).toEqual(
      ["adler", "art", "field", "fountain", "hancock", "lakepoint", "marina", "mart", "park", "shedd", "soldier", "tribune", "trump", "wheel", "willis", "wrigley"],
    );
  });

  it("places the Museum Campus footprints at their real locations", () => {
    // Same equirectangular projection as the packer, about State and Madison.
    const at = (lat: number, lon: number) => [(lon + 87.6278) * 111320 * Math.cos((41.882 * Math.PI) / 180), (lat - 41.882) * 111320];
    const real = { field: at(41.8663, -87.617), shedd: at(41.8676, -87.614), adler: at(41.8663, -87.6068) };
    for (const k of ["field", "shedd", "adler"] as const) {
      expect(plan[k].length, k).toBeGreaterThan(8);
      expect(dist(centroid(plan[k]), real[k]), k).toBeLessThan(80);
    }
    const lm = Object.fromEntries(FLIGHT.landmarks.map((l) => [l.key, l.at]));
    for (const [k, [e, n]] of Object.entries(real)) {
      const w = planToWorld(e!, n!, 0);
      expect(Math.hypot(lm[k]![0] - w[0], lm[k]![2] - w[2]) / WM, k).toBeLessThan(80);
    }
  });

  it("places the river and Michigan Avenue landmarks at their real locations", () => {
    const at = (lat: number, lon: number) => [(lon + 87.6278) * 111320 * Math.cos((41.882 * Math.PI) / 180), (lat - 41.882) * 111320];
    // Wrigley's stop sits between it and Tribune Tower; the Mart's leans west toward the river fork at Wolf Point.
    const real = {
      marina: at(41.888, -87.6288), wrigley: at(41.89, -87.6241), mart: at(41.8885, -87.6355),
      art: at(41.8796, -87.6237), soldier: at(41.8623, -87.6167),
      tribune: at(41.8904, -87.6233), lakepoint: at(41.8923, -87.6117),
    };
    const lm = Object.fromEntries(FLIGHT.landmarks.map((l) => [l.key, l.at]));
    for (const [k, [e, n]] of Object.entries(real)) {
      const w = planToWorld(e!, n!, 0);
      expect(Math.hypot(lm[k]![0] - w[0], lm[k]![2] - w[2]) / WM, k).toBeLessThan(100);
      expect(dist(POI_PLAN[k as keyof typeof POI_PLAN], [e!, n!]), k).toBeLessThan(100);
    }
    expect(plan.marina).toHaveLength(2);
    for (const t of plan.marina) {
      const c = centroid(t);
      const radii = t.map((p) => dist(p, c));
      expect(Math.min(...radii), "Marina City is round").toBeGreaterThan(17);
      expect(Math.max(...radii)).toBeLessThan(23);
    }
    expect(dist(centroid(plan.mart), real.mart)).toBeLessThan(60);
    expect(plan.sfColonnades).toHaveLength(4);
    expect(plan.sfBowl).toHaveLength(2);
    // The towers the fly-by lifts over sit on their outlines.
    for (const p of [...plan.marina, ...plan.wolfPoint, plan.mart]) {
      const c = centroid(p);
      expect(Math.min(...SOLIDS.map((s) => dist(s, c)))).toBeLessThan(25);
    }
  });

  it("keeps each new landmark's detail points about its anchor", () => {
    // Plan metres: the Mart's variant also lights the river's three arms at the fork.
    const reach = { marina: 80, wrigley: 200, tribune: 120, lakepoint: 120, mart: 460, art: 270, soldier: 220 };
    for (const [k, rad] of Object.entries(reach)) {
      const li = FLIGHT.landmarks.findIndex((l) => l.key === k);
      const d = chicagoDef.build(N, { seed: 7, detail: [li + 1] });
      const [ax, , az] = planToWorld(POI_PLAN[k as keyof typeof POI_PLAN][0]!, POI_PLAN[k as keyof typeof POI_PLAN][1]!, 0);
      let moved = 0;
      for (let i = 0; i < N; i++) {
        const o = i * 4;
        if (d.pos[o] === built.pos[o] && d.pos[o + 1] === built.pos[o + 1] && d.pos[o + 2] === built.pos[o + 2]) continue;
        moved++;
        expect(Math.hypot(d.pos[o]! - ax, d.pos[o + 2]! - az) / WM, k).toBeLessThan(rad);
      }
      expect(moved, k).toBeGreaterThan(N * 0.05);
    }
  });

  it("keeps the street grid on the real Loop lines and out of the cited towers", () => {
    const gaps = (v: number[]) => v.slice(1).map((x, i) => Math.abs(x - v[i]!));
    // Real Loop blocks run about 100 to 150 m; the old uniform grid was 201 m.
    for (const g of gaps(LOOP_EW.filter((n) => n < 140 && n > -600))) expect(g).toBeLessThan(160);
    for (const g of gaps(LOOP_NS.filter((e) => e > -760 && e < 300))) expect(g).toBeLessThan(160);
    // Trump's outline takes in its Wabash and Kinzie podium, so it is left out.
    for (const t of plan.towers.filter((_, i) => i !== 2)) {
      const es = t.map((p) => p[0]!);
      const ns = t.map((p) => p[1]!);
      for (const e of LOOP_NS) expect(e > Math.min(...es) + 3 && e < Math.max(...es) - 3, `street e=${e} through a tower`).toBe(false);
      for (const n of LOOP_EW) expect(n > Math.min(...ns) + 3 && n < Math.max(...ns) - 3, `street n=${n} through a tower`).toBe(false);
    }
  });

  it("reaches the South Loop and a little of the West Loop", () => {
    const south = plan.river[2]!;
    // The south branch runs past Roosevelt Road and the shore past 18th Street.
    expect(south.at(-1)![1]).toBeLessThan(-1650);
    expect(Math.min(...plan.shore.map((p) => p[1]!))).toBeLessThan(-2700);
    let sl = 0;
    let wl = 0;
    for (let k = 0; k < N; k++) {
      const e = built.pos[k * 4 + 2]! / WM + FOUNTAIN.center[0]!;
      const n = built.pos[k * 4]! / WM + FOUNTAIN.center[1]!;
      const tall = (built.pos[k * 4 + 1]! - GROUND_Y) / VM > 20;
      if (tall && n < -1700 && n > -2700 && e > -500 && e < 800) sl++;
      if (tall && e < -950 && n > -650 && n < 330) wl++;
    }
    expect(sl / N, "South Loop buildings").toBeGreaterThan(0.01);
    expect(wl / N, "West Loop buildings").toBeGreaterThan(0.002);
  });

  it("gives the show about 4% of points: every launch slot gets stars of FW_TRAIL samples", () => {
    let fw = 0;
    const slots = new Map<number, Map<number, number>>();
    for (let k = 0; k < N; k++) {
      if (Math.floor(built.aux[k * 4 + 3]! + 1e-4) !== MODE.FIREWORK) continue;
      fw++;
      const su = (built.aux[k * 4 + 3]! % 1) * FW_SLOTS;
      const star = Math.round((built.pos[k * 4 + 3]! % 1) * 1e4);
      const m = slots.get(Math.floor(su)) ?? new Map<number, number>();
      m.set(star, (m.get(star) ?? 0) + 1);
      slots.set(Math.floor(su), m);
      expect(built.pos[k * 4 + 2]! / WM + FOUNTAIN.center[0]!).toBeGreaterThan(Math.max(...plan.pier.map((p) => p[0]!)));
      // Launched from the barge deck, a star's direction scaled to the reference reach.
      expect(built.pos[k * 4 + 1]!).toBeCloseTo(GROUND_Y, 4);
      expect(Math.hypot(built.aux[k * 4]!, built.aux[k * 4 + 1]!, built.aux[k * 4 + 2]!)).toBeGreaterThan(0.3);
    }
    expect(fw / N).toBeGreaterThan(0.035);
    expect(fw / N).toBeLessThan(0.05);
    expect(slots.size).toBe(FW_SLOTS);
    for (const m of slots.values()) {
      expect(m.size).toBeGreaterThanOrEqual(5);
      const whole = [...m.values()].filter((c) => c === FW_TRAIL).length;
      // Only the slot's last star may run short, so every slot spends its exact share.
      expect(whole).toBeGreaterThanOrEqual(m.size - 1);
    }
  });

  it("floats a launch barge under every burst and spectator boats out on the lake", () => {
    const hull = (k: number) => Math.floor(built.aux[k * 4 + 3]!) === 0 && (built.pos[k * 4 + 3]! % 1) > 0.015 && (built.pos[k * 4 + 3]! % 1) < 0.025 && built.pos[k * 4 + 1]! > GROUND_Y + 0.3 * VM;
    const spots = FW_BURSTS.map((b) => planToWorld(b.e, b.n, 0));
    let spectators = 0;
    const barges = spots.map(() => 0);
    for (let k = 0; k < N; k++) {
      if (!hull(k)) continue;
      const x = built.pos[k * 4]!;
      const z = built.pos[k * 4 + 2]!;
      spots.forEach((s, i) => {
        if (Math.hypot(x - s[0], z - s[2]) < 80 * WM) barges[i]!++;
      });
      if (!spots.some((s) => Math.hypot(x - s[0], z - s[2]) < 200 * WM)) spectators++;
    }
    barges.forEach((c) => expect(c).toBeGreaterThan(2));
    expect(spectators).toBeGreaterThan(20);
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

  it("detail variants move only far points, packing about 10% more onto the landmark", () => {
    FLIGHT.landmarks.forEach((lm, li) => {
      const d = chicagoDef.build(N, { seed: 7, detail: [li + 1] });
      const near = (pos: Float32Array) => {
        let c = 0;
        for (let i = 0; i < N; i++) if (Math.hypot(pos[i * 4]! - lm.at[0], pos[i * 4 + 2]! - lm.at[2]) < 300 * WM) c++;
        return c;
      };
      let moved = 0;
      for (let i = 0; i < N; i++) {
        const o = i * 4;
        if (d.pos[o] === built.pos[o] && d.pos[o + 1] === built.pos[o + 1] && d.pos[o + 2] === built.pos[o + 2]) continue;
        moved++;
        expect(Math.hypot(built.pos[o]! - lm.at[0], built.pos[o + 2]! - lm.at[2]), lm.key).toBeGreaterThan(800 * WM);
      }
      expect(moved / N, lm.key).toBeGreaterThan(0.05);
      expect(moved / N, lm.key).toBeLessThanOrEqual(0.1);
      expect(near(d.pos) - near(built.pos), lm.key).toBeGreaterThan(N * 0.05);
    });
  });

  it("turns the wheel about its hub, with gondolas keyed to a spoke and its pivot", () => {
    const [hx, hy] = planToWorld(WHEEL_PLAN[0], WHEEL_PLAN[1], 32.5);
    let gondolas = 0;
    let rigid = 0;
    for (let k = 0; k < N; k++) {
      if (Math.floor(built.aux[k * 4 + 3]! + 1e-4) !== MODE.ROTATE) continue;
      expect(built.aux[k * 4]).toBeCloseTo(hx, 5);
      expect(built.aux[k * 4 + 1]).toBeCloseTo(hy, 5);
      const u = (built.aux[k * 4 + 3]! + 1e-6) % 1;
      if (u >= 0.5) {
        gondolas++;
        expect(built.aux[k * 4 + 2]).toBeCloseTo(28 * VM, 5);
      } else rigid++;
    }
    expect(gondolas).toBeGreaterThan(10);
    expect(rigid).toBeGreaterThan(30);
    expect(WHEEL_TURN_S).toBeGreaterThanOrEqual(60);
    expect(WHEEL_TURN_S).toBeLessThanOrEqual(90);
  });

  it("keeps the packed data in sync with its sources and within budget", () => {
    const src = JSON.parse(readFileSync(new URL("../../scripts/data/chicago-sources.json", import.meta.url), "utf8"));
    expect(Buffer.compare(buildChicagoBin(src), bin)).toBe(0);
    expect(gzipSync(bin).length).toBeLessThan(70 * 1024);
  });
});

describe("sea-horse spouts", () => {
  const [cx, , cz] = planToWorld(FOUNTAIN.center[0]!, FOUNTAIN.center[1]!, 0);
  const mouthY = GROUND_Y + 2.75 * FOUNTAIN.X * WM;
  const spouts = [...Array(N).keys()].filter((i) => {
    const mode = Math.floor(built.aux[i * 4 + 3]!);
    return mode === MODE.FOUNTAIN && Math.hypot(built.pos[i * 4]! - cx, built.pos[i * 4 + 2]! - cz) > 80 * WM;
  });
  // Mirrors modes/fountain.ts: launch at pos, flight time from the packed landing ratio.
  const flight = (i: number) => {
    const vy = built.aux[i * 4 + 1]!;
    const sEnd = ((0.5 + Math.floor((built.aux[i * 4 + 3]! % 1) * 32) * 0.125) * vy) / 3;
    const at = (s: number) => [built.pos[i * 4]! + built.aux[i * 4]! * s, built.pos[i * 4 + 1]! + vy * s - 3 * s * s, built.pos[i * 4 + 2]! + built.aux[i * 4 + 2]! * s];
    return { vy, sEnd, at };
  };

  it("has spout particles", () => expect(spouts.length).toBeGreaterThan(100));

  it("launches at the mouth and lands in the pool's water", () => {
    for (const i of spouts) {
      const { sEnd, at } = flight(i);
      expect(Math.abs(at(0)[1]! - mouthY)).toBeLessThan(0.05 * WM);
      expect(Math.abs(at(sEnd)[1]! - GROUND_Y)).toBeLessThan(1.2 * WM);
    }
  });

  it("arcs out flat and falls monotonically, reaching several metres", () => {
    for (const i of spouts) {
      const { vy, sEnd, at } = flight(i);
      expect(at(vy / 6)[1]! - mouthY).toBeLessThan(1.5 * FOUNTAIN.X * WM);
      let last = Infinity;
      for (let k = 0; k <= 20; k++) {
        const y = at(vy / 6 + ((sEnd - vy / 6) * k) / 20)[1]!;
        expect(y).toBeLessThanOrEqual(last + 1e-9);
        last = y;
      }
      const [x0, , z0] = at(0);
      const [x1, , z1] = at(sEnd);
      expect(Math.hypot(x1! - x0!, z1! - z0!)).toBeGreaterThan(4 * FOUNTAIN.X * WM);
    }
  });

  it("pins fountain points to their path so the spring sim cannot smear them into a ring", () => {
    expect(fountain).toMatch(/gSnap\s*=\s*1\.0/);
  });
});
