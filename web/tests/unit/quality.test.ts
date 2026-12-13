import { describe, expect, it } from "vitest";
import {
  FAST_MS,
  LEVELS,
  Ladder,
  SIZES,
  fastWindow,
  gpuHeadroom,
  learnedWriter,
  loadLearned,
  newSession,
  nextLevel,
  saveLearned,
  startQuality,
} from "../../src/particles/quality";

const frames = (n: number, ms: number) => Array.from({ length: n }, () => ms);
const base = { software: false, saveData: false, cores: 8, small: false, coarse: false };
const REFRESH = 16.7;
const fast = frames(Math.ceil(FAST_MS / REFRESH) + 1, REFRESH);
const slow = frames(60, 25);
const roomy = (gpu: number) => frames(60, gpu);

class Mem {
  data = new Map<string, string>();
  writes = 0;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.writes++;
    this.data.set(k, v);
  }
}

describe("quality", () => {
  it("has five levels from full to 40 %", () => {
    expect(LEVELS).toEqual([
      { dpr: 3, frac: 1 },
      { dpr: 2, frac: 0.8 },
      { dpr: 2, frac: 0.6 },
      { dpr: 1.5, frac: 0.5 },
      { dpr: 1, frac: 0.4 },
    ]);
  });
  it("starts software GL at the lowest level and holds it there", () => {
    expect(startQuality({ ...base, software: true })).toMatchObject({ size: 192, level: 4, maxDpr: 1, top: 4, remember: false });
  });
  it("starts roomy desktops at 512², other desktops and phones at 320²", () => {
    expect(startQuality(base)).toMatchObject({ size: 512, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, cores: 4 })).toMatchObject({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, memory: 4 })).toMatchObject({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620, D3D11)" })).toMatchObject({ size: 320, level: 0, maxDpr: 2 });
    expect(startQuality({ ...base, renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max)" }).size).toBe(512);
    expect(startQuality({ ...base, pin: 320 }).size).toBe(320);
    expect(startQuality({ ...base, small: true })).toMatchObject({ size: 320, level: 0, maxDpr: 3 });
    expect(startQuality({ ...base, coarse: true })).toMatchObject({ size: 320, level: 0, maxDpr: 3 });
    expect(startQuality({ ...base, saveData: true })).toMatchObject({ size: 192, level: 4, maxDpr: 1, remember: false });
    expect(startQuality({ ...base, cores: 2 })).toMatchObject({ size: 192, level: 4, maxDpr: 1, remember: false });
  });
  it("never guesses 1024 at start, whatever the device", () => {
    for (const cores of [1, 4, 8, 16, 64])
      for (const memory of [2, 8, 32])
        for (const small of [false, true])
          for (const coarse of [false, true]) expect(startQuality({ ...base, cores, memory, small, coarse }).size).not.toBe(1024);
  });
  it("reaches 1024 only from memory or a pin, and never on a phone from memory", () => {
    const learned = { size: 1024, level: 2, cap: 1024 } as const;
    expect(startQuality({ ...base, learned })).toMatchObject({ size: 1024, level: 2, maxSize: 1024, remember: true });
    expect(startQuality({ ...base, coarse: true, learned })).toMatchObject({ size: 512, maxSize: 512 });
    expect(startQuality({ ...base, pin: 1024 })).toMatchObject({ size: 1024, remember: false });
  });
  it("keeps the floor for software and saveData even with a memory", () => {
    const learned = { size: 1024, level: 0, cap: 1024 } as const;
    expect(startQuality({ ...base, software: true, learned })).toMatchObject({ size: 192, level: 4, top: 4 });
    expect(startQuality({ ...base, saveData: true, learned })).toMatchObject({ size: 192, level: 4, top: 4 });
  });
  it("lets a pin win over memory", () => {
    expect(startQuality({ ...base, pin: 192, learned: { size: 1024, level: 3, cap: 1024 } })).toMatchObject({ size: 192, level: 0, remember: false });
  });
  it("nextLevel steps down one level on a slow window", () => {
    expect(nextLevel(0, frames(60, 25), 16.7)).toBe(1);
    expect(nextLevel(2, frames(60, 8), 8.3)).toBe(2);
    expect(nextLevel(4, frames(60, 25), 16.7)).toBe(4);
  });
  it("ignores a single long gap", () => {
    expect(nextLevel(1, [5000, ...frames(10, 8)], 8.3)).toBe(1);
  });
});

describe("fastWindow", () => {
  it("needs FAST_MS of frames, nearly all on time", () => {
    expect(fastWindow(frames(100, REFRESH), REFRESH)).toBe(false);
    expect(fastWindow(fast, REFRESH)).toBe(true);
    expect(fastWindow([...fast, ...frames(5, 22)], REFRESH)).toBe(true);
    expect(fastWindow([...fast, ...frames(40, 22)], REFRESH)).toBe(false);
  });
});

describe("gpuHeadroom", () => {
  it("is headroom under half the refresh interval", () => {
    expect(gpuHeadroom(roomy(5), REFRESH)).toBe(true);
    expect(gpuHeadroom(roomy(9), REFRESH)).toBe(false);
  });
  it("is unknown without enough valid samples", () => {
    expect(gpuHeadroom([], REFRESH)).toBeNull();
    expect(gpuHeadroom(roomy(5).slice(0, 29), REFRESH)).toBeNull();
  });
  it("discards disjoint and invalid samples", () => {
    const junk = [-1, 0, NaN, Infinity, 1e6];
    expect(gpuHeadroom([...roomy(5).slice(0, 29), ...junk], REFRESH)).toBeNull();
    // Without discarding, the huge values would push the median over half the refresh.
    expect(gpuHeadroom([...roomy(5), ...frames(50, 1e6)], REFRESH)).toBe(true);
  });
});

describe("Ladder", () => {
  it("steps up after a sustained fast window with GPU headroom", () => {
    const l = new Ladder(2);
    expect(l.step(fast, roomy(5), REFRESH)).toBe("up");
    expect(l.level).toBe(1);
  });
  it("stays put on a fast window when the GPU timer shows no headroom", () => {
    const l = new Ladder(2);
    expect(l.step(fast, roomy(12), REFRESH)).toBeNull();
    expect(l.level).toBe(2);
  });
  it("probes up without a timer and stays down after the probe fails", () => {
    const l = new Ladder(2);
    expect(l.step(fast, [], REFRESH)).toBe("up");
    expect(l.step(slow, [], REFRESH)).toBe("down");
    expect(l.ceil).toBe(2);
    expect(l.step(fast, [], REFRESH)).toBeNull();
    expect(l.level).toBe(2);
  });
  it("steps down after a slow window and retries a demoted level once", () => {
    const l = new Ladder(0);
    expect(l.step(slow, [], REFRESH)).toBe("down");
    expect(l.step(fast, [], REFRESH)).toBe("up");
    expect(l.step(slow, [], REFRESH)).toBe("down");
    expect(l.step(fast, [], REFRESH)).toBeNull();
    expect(l.level).toBe(1);
  });
  it("does not oscillate over a long alternating fast/slow sequence", () => {
    const l = new Ladder(0);
    let changes = 0;
    for (let i = 0; i < 200; i++) if (l.step(i % 2 ? fast : slow, [], REFRESH)) changes++;
    // Per level: one demotion, one probe up, one failed probe down; plus one grow and one shrink.
    expect(changes).toBeLessThanOrEqual(3 * LEVELS.length);
    const settled = l.level;
    for (let i = 0; i < 50; i++) l.step(i % 2 ? fast : slow, [], REFRESH);
    expect(l.level).toBe(settled);
  });
  it("asks to grow once at the top and to shrink once at the floor", () => {
    const top = new Ladder(0);
    expect(top.step(fast, roomy(3), REFRESH)).toBe("grow");
    expect(top.step(fast, roomy(3), REFRESH)).toBeNull();
    const floor = new Ladder(4);
    expect(floor.step(slow, [], REFRESH)).toBe("shrink");
    expect(floor.step(slow, [], REFRESH)).toBeNull();
    expect(floor.level).toBe(4);
  });
  it("never climbs above a held floor", () => {
    const l = new Ladder(4, 4);
    for (let i = 0; i < 10; i++) expect(l.step(fast, roomy(1), REFRESH)).toBeNull();
    expect(l.level).toBe(4);
  });
});

describe("crispness on a 2x display", () => {
  const R = "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max)";
  const dprAt = (level: number) => Math.min(2, LEVELS[level]!.dpr);
  /** One page load: restore, run slow windows like the director, persist every step. */
  const session = (m: Mem, slowSteps: number) => {
    newSession();
    const q = startQuality({ ...base, renderer: R, learned: loadLearned(m, R) });
    const l = new Ladder(q.level, q.top);
    const write = learnedWriter(q, m, R);
    for (let i = 0; i < slowSteps; i++) if (l.step(slow, [], REFRESH) === "down") write({ size: q.size, level: l.level, cap: q.maxSize });
    return { start: q.level, end: l.level };
  };
  it("a loaded-machine session does not leave the next visit blurry", () => {
    const m = new Mem();
    session(m, 4);
    expect(dprAt(session(m, 0).start)).toBeGreaterThanOrEqual(1.5);
  });
  it("drops particle count before resolution below dpr 1.5", () => {
    const firstBlur = LEVELS.findIndex((x) => Math.min(2, x.dpr) < 1.5);
    const fracs = LEVELS.slice(0, firstBlur).map((x) => x.frac);
    expect(fracs.length).toBeGreaterThanOrEqual(3);
    expect(fracs.at(-1)!).toBeLessThanOrEqual(0.5);
  });
  it("persists a step-down only once a second session confirms it", () => {
    const m = new Mem();
    session(m, 2);
    const b = session(m, 2);
    expect(b.start).toBe(0);
    expect(session(m, 0).start).toBeGreaterThan(0);
  });
  it("a calm session clears an unconfirmed step-down", () => {
    const m = new Mem();
    session(m, 2);
    saveLearned(m, R, { size: 320, level: 0, cap: 1024 });
    session(m, 2);
    expect(session(m, 0).start).toBe(0);
  });
  it("retries climbing above a failed ceiling after a long quiet stretch", () => {
    const l = new Ladder(2);
    expect(l.step(fast, [], REFRESH)).toBe("up");
    expect(l.step(slow, [], REFRESH)).toBe("down");
    expect(l.step(fast, [], REFRESH)).toBeNull();
    let up: string | null = null;
    for (let i = 0; i < 200 && up !== "up"; i++) up = l.step(fast, [], REFRESH);
    expect(up).toBe("up");
    expect(l.level).toBe(1);
  });
});

describe("learned memory", () => {
  const R = "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max)";
  it("round-trips the settled size and level", () => {
    const m = new Mem();
    saveLearned(m, R, { size: 1024, level: 2, cap: 1024 });
    newSession();
    saveLearned(m, R, { size: 1024, level: 2, cap: 1024 });
    expect(loadLearned(m, R)).toEqual({ size: 1024, level: 2, cap: 1024 });
  });
  it("ignores bad JSON, bad values, another renderer and other versions", () => {
    const m = new Mem();
    expect(loadLearned(m, R)).toBeNull();
    m.data.set("particles.quality.v2", "{not json");
    expect(loadLearned(m, R)).toBeNull();
    for (const v of [{ size: 777, level: 0, cap: 1024 }, { size: 512, level: 9, cap: 1024 }, { size: 512, level: 1.5, cap: 1024 }, { size: 1024, level: 0, cap: 512 }]) {
      m.data.set("particles.quality.v2", JSON.stringify({ ...v, renderer: R }));
      expect(loadLearned(m, R)).toBeNull();
    }
    saveLearned(m, R, { size: 512, level: 1, cap: 1024 });
    expect(loadLearned(m, "Another GPU")).toBeNull();
    const v0 = new Mem();
    v0.data.set("particles.quality.v0", JSON.stringify({ size: 512, level: 1, cap: 1024, renderer: R }));
    expect(loadLearned(v0, R)).toBeNull();
  });
  it("survives storage that throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadLearned(bad, R)).toBeNull();
    expect(() => saveLearned(bad, R, { size: 512, level: 0, cap: 1024 })).not.toThrow();
    expect(loadLearned(undefined, R)).toBeNull();
  });
  it("never writes when pinned or held at the floor", () => {
    for (const q of [startQuality({ ...base, pin: 512 }), startQuality({ ...base, software: true })]) {
      const m = new Mem();
      learnedWriter(q, m, R)({ size: 512, level: 1, cap: 1024 });
      expect(m.writes).toBe(0);
    }
    const m = new Mem();
    learnedWriter(startQuality(base), m, R)({ size: 512, level: 1, cap: 1024 });
    expect(m.writes).toBe(1);
  });
  it("only offers sizes from the grid ladder", () => {
    expect(SIZES).toEqual([192, 320, 512, 1024]);
  });
});
