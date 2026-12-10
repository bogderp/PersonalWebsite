import { describe, expect, it } from "vitest";
import { CELL, formations as gamesMods } from "../../src/particles/formations/games";
import { BARS, BEAT_S, formations as musicMods } from "../../src/particles/formations/music";
import { formations as snowMods, trailPoint } from "../../src/particles/formations/snowboard";
import { LOADERS } from "../../src/particles/registry";
import { MODE } from "../../src/particles/writer";
import { expectWellFormed } from "./helpers/formation";

const N = 4096;
const games = gamesMods.games!;
const music = musicMods.music!;
const snowboard = snowMods.snowboard!;
const modeOf = (aux: Float32Array, i: number) => Math.floor(aux[i * 4 + 3]!);

describe("games", () => {
  it("is well formed", () => expectWellFormed(games, N));
  it("keeps every point on the pixel grid at rest", () => {
    const f = games.build(N, { seed: 7 });
    for (let i = 0; i < N; i++) {
      for (const c of [0, 1]) {
        const v = f.pos[i * 4 + c]! / CELL;
        expect(Math.abs(v - Math.round(v)) * CELL, `point ${i} axis ${c}`).toBeLessThan(1e-6);
      }
    }
  });
  it("breaks part of the controller into falling blocks", () => {
    const f = games.build(N, { seed: 7 });
    let fall = 0;
    for (let i = 0; i < N; i++) if (modeOf(f.aux, i) === MODE.FALL) fall++;
    expect(fall).toBeGreaterThan(N * 0.1);
    expect(fall).toBeLessThan(N * 0.6);
  });
});

describe("music", () => {
  it("is well formed", () => expectWellFormed(music, N));
  it("has at least 24 bars evenly spaced on a ring", () => {
    const f = music.build(N, { seed: 7 });
    const sum = Array.from({ length: BARS }, () => ({ x: 0, z: 0, n: 0 }));
    for (let i = 0; i < N; i++) {
      if (modeOf(f.aux, i) !== MODE.PULSE) continue;
      const bar = Math.floor((f.aux[i * 4 + 3]! % 1) * 24);
      sum[bar]!.x += f.pos[i * 4]!;
      sum[bar]!.z += f.pos[i * 4 + 2]!;
      sum[bar]!.n++;
    }
    expect(BARS).toBeGreaterThanOrEqual(24);
    expect(sum.every((s) => s.n > 20)).toBe(true);
    const ang = sum.map((s) => Math.atan2(s.z, s.x));
    const rad = sum.map((s) => Math.hypot(s.x, s.z) / s.n);
    for (const r of rad) expect(r).toBeCloseTo(rad[0]!, 1);
    for (let k = 0; k < BARS; k++) {
      const d = (((ang[(k + 1) % BARS]! - ang[k]!) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      expect(d, `gap after bar ${k}`).toBeCloseTo((2 * Math.PI) / BARS, 1);
    }
  });
  it("beats at 120 BPM from a fixed pattern, with no audio", () => {
    expect(BEAT_S).toBe(0.5);
    const p = music.pulse!;
    const bar = 8 * 0.25;
    for (const t of [0, 0.3, 0.77, 1.4]) {
      expect(p(t)).toBe(p(t + bar));
      expect(p(t)).toBeGreaterThanOrEqual(0);
      expect(p(t)).toBeLessThanOrEqual(1);
    }
    expect(p(0)).toBeGreaterThan(p(0.2));
    expect(p(BEAT_S)).toBeGreaterThan(0.5);
  });
});

describe("snowboard", () => {
  it("is well formed", () => expectWellFormed(snowboard, N));
  it("carves a trail that crosses the ridge centreline at least twice", () => {
    let crossings = 0;
    for (let k = 1; k <= 200; k++) {
      if (Math.sign(trailPoint((k - 1) / 200)[0]) * Math.sign(trailPoint(k / 200)[0]) < 0) crossings++;
    }
    expect(crossings).toBeGreaterThanOrEqual(2);
  });
  it("puts points on the trail and sprays powder", () => {
    const f = snowboard.build(N, { seed: 7 });
    for (const s of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const [x, y] = trailPoint(s);
      let best = Infinity;
      for (let i = 0; i < N; i++) best = Math.min(best, Math.hypot(f.pos[i * 4]! - x, f.pos[i * 4 + 1]! - y));
      expect(best, `trail at ${s}`).toBeLessThan(0.08);
    }
    let spray = 0;
    for (let i = 0; i < N; i++) if (modeOf(f.aux, i) === MODE.SPRAY) spray++;
    expect(spray).toBeGreaterThan(N * 0.03);
  });
});

describe("registry", () => {
  it("hands each id its module", async () => {
    expect((await LOADERS.games()).formations.games).toBe(games);
    expect((await LOADERS.snowboard()).formations.snowboard).toBe(snowboard);
    expect((await LOADERS.music()).formations.music).toBe(music);
  });
});
