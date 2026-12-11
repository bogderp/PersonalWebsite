import { describe, expect, it } from "vitest";
import { NAME_FADE_DONE, NAME_FADE_S, beatProgress, easeInOutExpo, jumpDuration, nameFadeDue, nearestBeat } from "../../src/particles/scroll";

const tops = Array.from({ length: 30 }, (_, i) => i * 900);

describe("beatProgress", () => {
  it("is at beat 0, t 0 at the top", () => expect(beatProgress(0, tops, 900)).toEqual({ index: 0, t: 0 }));
  it("morphs over the last 0.95 vh before the next beat", () => {
    expect(beatProgress(900 - 855, tops, 900)).toEqual({ index: 0, t: 0 });
    expect(beatProgress(900 - 427.5, tops, 900).t).toBeCloseTo(0.5);
    expect(beatProgress(899, tops, 900).t).toBeCloseTo(1, 2);
  });
  it("handles any beat count, including the last beat", () => {
    const last = tops.length - 1;
    expect(beatProgress(tops[last]!, tops, 900)).toEqual({ index: last, t: 0 });
    expect(beatProgress(tops[last]! + 5000, tops, 900)).toEqual({ index: last, t: 0 });
    expect(beatProgress(100, [0], 900)).toEqual({ index: 0, t: 0 });
    expect(beatProgress(100, [], 900)).toEqual({ index: 0, t: 0 });
  });
  it("starts the next beat exactly at its top", () => {
    expect(beatProgress(900, tops, 900)).toEqual({ index: 1, t: 0 });
  });
  it("rounds to the nearest beat", () => {
    expect(nearestBeat({ index: 3, t: 0.49 }, 30)).toBe(3);
    expect(nearestBeat({ index: 3, t: 0.5 }, 30)).toBe(4);
    expect(nearestBeat({ index: 29, t: 0.9 }, 30)).toBe(29);
  });
});

describe("jumpDuration", () => {
  it("caps jump duration at 2.8 s", () => expect(jumpDuration(100 * 900, 900)).toBe(2.8));
  it("grows with distance from 1.1 s", () => {
    expect(jumpDuration(0, 900)).toBeCloseTo(1.1);
    expect(jumpDuration(900, 900)).toBeCloseTo(1.22);
    expect(jumpDuration(-900, 900)).toBeCloseTo(1.22);
  });
});

describe("easeInOutExpo", () => {
  it("is anchored at 0 and 1 and symmetric", () => {
    expect(easeInOutExpo(0)).toBe(0);
    expect(easeInOutExpo(1)).toBe(1);
    expect(easeInOutExpo(0.5)).toBeCloseTo(0.5);
  });
});

describe("nameFadeDue", () => {
  const ok = { shownAt: 1, time: 4.1, introS: 2.6, real: true, onName: true };
  it("fires once the name has been on the GPU for the intro", () => expect(nameFadeDue(ok)).toBe(true));
  it("waits when the name formation was never uploaded", () => expect(nameFadeDue({ ...ok, shownAt: null })).toBe(false));
  it("waits for the intro to run after the upload, not after start", () => {
    expect(nameFadeDue({ ...ok, shownAt: 3, time: 4.1 })).toBe(false);
  });
  it("starts early enough to finish at 75% of the dot name's draw-in", () => {
    const end = 1 + 2.6 * NAME_FADE_DONE;
    expect(nameFadeDue({ ...ok, time: end - NAME_FADE_S - 0.01 })).toBe(false);
    expect(nameFadeDue({ ...ok, time: end - NAME_FADE_S })).toBe(true);
  });
  it("needs the real def, on the name beat", () => {
    expect(nameFadeDue({ ...ok, real: false })).toBe(false);
    expect(nameFadeDue({ ...ok, onName: false })).toBe(false);
  });
});
