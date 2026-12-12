import { describe, expect, it } from "vitest";
import { INTRO_KIND, INTROS, pickIntro } from "../../src/particles/intro";

const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length]!;
};

describe("pickIntro", () => {
  it("honours a pinned name, santa included outside December", () => {
    expect(pickIntro({ pin: "santa", month: 5, rand: seq(0.2) })).toEqual({ name: "santa", kind: INTRO_KIND.santa, side: -1 });
    expect(pickIntro({ pin: "rain", month: 11, rand: seq(0.7) }).name).toBe("rain");
  });
  it("keeps shader kinds stable now burst and sweep are gone", () => {
    expect(INTROS).not.toContain("burst");
    expect(INTROS).not.toContain("sweep");
    expect(pickIntro({ pin: "wipe", month: 0, rand: seq(0.5) }).kind).toBe(8);
  });
  it("ignores an unknown pin", () => {
    expect(pickIntro({ pin: "nope", month: 0, rand: seq(0.6, 0) }).name).toBe("swarm");
  });
  it("favours Santa in December without always picking him", () => {
    expect(pickIntro({ pin: null, month: 11, rand: seq(0.5, 0.2, 0) }).name).toBe("santa");
    expect(pickIntro({ pin: null, month: 11, rand: seq(0.5, 0.9, 0) }).name).toBe("swarm");
  });
  it("never picks santa outside December, and can reach every other pattern", () => {
    const seen = new Set<string>();
    for (let k = 0; k < 100; k++) seen.add(pickIntro({ pin: null, month: 3, rand: seq(0.5, k / 100) }).name);
    expect([...seen].sort()).toEqual(INTROS.filter((n) => n !== "santa").sort());
  });
});
