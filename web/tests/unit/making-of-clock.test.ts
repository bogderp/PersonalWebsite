import { describe, expect, it } from "vitest";
import { MorphClock, pickSection } from "../../src/scenes/making-of";

const KEYS = ["fork", "budget", "city", "sky", "ship", "fleet"];
const slotOf = (want: string | null) => (want ? KEYS.indexOf(want) + 1 : 0);
// Frame-time sequences (s) the clock must handle alike: steady, software GL, a crawl, a stall, jitter.
const RATES: Record<string, (i: number) => number> = {
  "60 fps": () => 1 / 60,
  "5 fps": () => 1 / 5,
  "1 fps": () => 1,
  "a 2 s stall": (i) => (i === 3 ? 2 : 1 / 60),
  jittery: (i) => [1 / 60, 1 / 8, 1 / 30, 0.4, 1 / 90][i % 5]!,
};

/** Steps until `done` or `limit` wall seconds; returns the wall time it took, or Infinity. */
function run(clock: MorphClock, frame: (i: number) => number, at: () => number, wants: (string | null)[], done: (s: { settled: boolean }) => boolean, limit = 60) {
  let wall = 0;
  for (let i = 0; wall < limit; i++) {
    const dt = frame(i);
    wall += dt;
    if (done(clock.step(dt, at(), (k) => wants[k] ?? null, slotOf))) return wall;
  }
  return Infinity;
}

describe("MorphClock", () => {
  for (const [name, frame] of Object.entries(RATES)) {
    it(`forms the first model and settles at ${name}`, () => {
      const c = new MorphClock(0, "city", slotOf);
      const took = run(c, frame, () => 0, ["city"], (s) => s.settled);
      expect(c.to.key).toBe("city");
      // Intro on the wall, then ten capped sim steps at most: a slow machine waits frames, never forever.
      expect(took).toBeLessThanOrEqual(2.6 + Math.max(0.5, 10 * frame(99)) + 2 + 1e-9);
    });

    it(`retargets after the dwell and finishes the morph on the wall clock at ${name}`, () => {
      const c = new MorphClock(0, "city", slotOf);
      run(c, frame, () => 0, ["city", "sky"], (s) => s.settled);
      const took = run(c, frame, () => 1, ["city", "sky"], () => c.to.key === "sky" && c.p >= 1);
      expect(c.from.key).toBe("city");
      expect(took).toBeLessThanOrEqual(0.15 + 1.1 + 2 + 1e-9);
    });
  }

  it("a section passed in less than the dwell is never targeted", () => {
    const c = new MorphClock(0, "city", slotOf);
    for (let i = 0; i < 6; i++) c.step(1 / 60, 1, (k) => ["city", "sky", "ship"][k]!, slotOf);
    for (let i = 0; i < 60; i++) c.step(1 / 60, 2, (k) => ["city", "sky", "ship"][k]!, slotOf);
    expect(c.to.key).toBe("ship");
    expect(c.from.key).toBe("city");
  });

  it("going back mid-morph runs the same morph in reverse", () => {
    const c = new MorphClock(0, "city", slotOf);
    const wants = ["city", "sky"];
    for (let i = 0; i < 20; i++) c.step(1 / 60, 1, (k) => wants[k]!, slotOf);
    const p = c.p;
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    for (let i = 0; i < 10; i++) c.step(1 / 60, 0, (k) => wants[k]!, slotOf);
    expect(c.to.key).toBe("city");
    expect(c.from.key).toBe("sky");
  });

  it("a stall ends the morph at once but the springs still get their steps before it reports settled", () => {
    const c = new MorphClock(0, "city", slotOf);
    expect(c.step(3, 0, () => "city", slotOf).settled).toBe(false);
    let frames = 1;
    while (!c.step(3, 0, () => "city", slotOf).settled) frames++;
    expect(frames).toBe(10);
  });

  it("asks for a diagram that is still building and holds the current target meanwhile", () => {
    const c = new MorphClock(0, "city", slotOf);
    const building = (w: string | null) => (w === "ship" ? undefined : slotOf(w));
    const s = c.step(1, 1, (k) => ["city", "ship"][k]!, building);
    expect(s.missing).toBe("ship");
    expect(c.to.key).toBe("city");
  });
});

// The page in miniature: a cold open, chapters (an untagged one keeps the diagram above), the trailing sections.
const PAGE: { h: number; want: string | null }[] = [
  { h: 900, want: "fork" },
  { h: 700, want: "budget" },
  { h: 500, want: "budget" },
  { h: 800, want: "city" },
  { h: 300, want: "city" },
  { h: 900, want: "sky" },
  { h: 700, want: "ship" },
  { h: 650, want: "fleet" },
  { h: 1200, want: null },
];
const VH = 900;
const bottoms = PAGE.reduce<number[]>((a, s) => [...a, (a.at(-1) ?? 0) + s.h], []);
const END = bottoms.at(-1)! - VH;

describe("40 px reading steps down and back up", () => {
  for (const [name, frame] of Object.entries(RATES)) {
    it(`each section's model settles while it is read, never held half-formed, at ${name}`, () => {
      let y = 0;
      let cur = pickSection(bottoms, -1, VH * 0.4, 0);
      const c = new MorphClock(cur, PAGE[cur]!.want, slotOf);
      let i = 0;
      const wantOf = (k: number) => PAGE[k]?.want ?? null;
      // One frame, or `wall` seconds of frames at this rate, with the reader at `y`.
      const advance = (wall: number) => {
        let s = { settled: false };
        for (let w = 0; w < wall; ) {
          const dt = frame(i++);
          w += dt;
          cur = pickSection(bottoms.map((b) => b - y), cur, VH * 0.4, VH * 0.06);
          s = c.step(dt, cur, wantOf, slotOf);
        }
        return s;
      };
      const seen = new Set<string>();
      const tried = new Set<number>([cur]);
      // A rest: held still past the dwell, the morph and twelve frames of settle, as a reader pausing.
      const rest = () => {
        let s = advance(1.9);
        for (let k = 0; k < 12 && !s.settled; k++) s = advance(1e-9);
        expect(s.settled, `held at ${y}`).toBe(true);
        expect(c.to.key).toBe(PAGE[cur]!.want);
        if (c.to.key) seen.add(c.to.key);
      };
      // The page's own intro first, as a reader arriving.
      while (!advance(1e-9).settled);
      for (const dir of [1, -1]) {
        for (let step = 0; ; step++) {
          y = Math.max(0, Math.min(END, y + 40 * dir));
          advance(0.05);
          // About a screen between rests, and on every section when it first holds the line.
          const fresh = !tried.has(cur);
          tried.add(cur);
          if (step % 12 === 11 || fresh) rest();
          if ((dir > 0 && y >= END) || (dir < 0 && y <= 0)) break;
        }
        rest();
      }
      expect([...seen].sort()).toEqual([...new Set(PAGE.map((s) => s.want).filter(Boolean))].sort());
    });
  }
});
