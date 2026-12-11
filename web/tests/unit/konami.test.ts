import { describe, expect, it } from "vitest";
import { CODE, createDetector, isUnlocked, setUnlocked, stepForKey, swipeStep, UNLOCK_KEY, type Step } from "../../src/scenes/konami";

const run = (steps: Step[]) => {
  const d = createDetector();
  return steps.map((s) => d.feed(s).done);
};

describe("detector", () => {
  it("completes on the full code", () => {
    expect(run([...CODE]).at(-1)).toBe(true);
  });
  it("does not complete on a wrong sequence", () => {
    const wrong: Step[] = ["up", "up", "down", "down", "left", "right", "left", "right", "a", "b"];
    expect(run(wrong).some(Boolean)).toBe(false);
  });
  it("restarts after a mistake and counts a stray first key", () => {
    expect(run(["up", "down", ...CODE]).at(-1)).toBe(true);
    expect(run(["up", "up", "up", ...CODE.slice(1)]).at(-1)).toBe(true);
  });
  it("takes eight swipes then two taps", () => {
    const s: Step[] = [...CODE.slice(0, 8), "tap", "tap"];
    expect(run(s).at(-1)).toBe(true);
    expect(run([...CODE.slice(0, 8), "tap"]).some(Boolean)).toBe(false);
  });
  it("does not take taps for arrows", () => {
    expect(run(["tap", "tap", ...CODE.slice(2)]).some(Boolean)).toBe(false);
  });
  it("maps keys and ignores others", () => {
    expect(stepForKey("ArrowUp")).toBe("up");
    expect(stepForKey("B")).toBe("b");
    expect(stepForKey("x")).toBeNull();
  });
});

describe("swipeStep", () => {
  it("reads the dominant axis", () => {
    expect(swipeStep(80, 10)).toBe("right");
    expect(swipeStep(-80, 10)).toBe("left");
    expect(swipeStep(5, -90)).toBe("up");
    expect(swipeStep(5, 90)).toBe("down");
  });
  it("ignores short moves", () => {
    expect(swipeStep(10, 10)).toBeNull();
  });
});

describe("unlock storage", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("round-trips and re-locks", () => {
    const s = mem();
    expect(isUnlocked(s)).toBe(false);
    setUnlocked(true, s);
    expect(s.getItem(UNLOCK_KEY)).toBe("1");
    expect(isUnlocked(s)).toBe(true);
    setUnlocked(false, s);
    expect(isUnlocked(s)).toBe(false);
  });
  it("treats storage errors as locked and never throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(isUnlocked(bad)).toBe(false);
    expect(() => setUnlocked(true, bad)).not.toThrow();
    expect(() => setUnlocked(false, bad)).not.toThrow();
    expect(isUnlocked(null)).toBe(false);
  });
});
