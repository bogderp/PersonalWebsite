import { describe, expect, it } from "vitest";
import { needsThread, scenesToLoad, whenIdle } from "../../src/scenes/boot";

const el = (scene: string, animate = true) => ({
  getAttribute: (n: string) => (n === "data-scene" ? scene : n === "data-animate" && animate ? "" : null),
});

describe("boot", () => {
  it("loads each animated known scene once, in DOM order", () =>
    expect(scenesToLoad([el("state"), el("signal"), el("state"), el("career", false), el("off-piste")], false)).toEqual([
      "state",
      "signal",
    ]));
  it("loads nothing under reduced motion", () => expect(scenesToLoad([el("signal")], true)).toEqual([]));
  it("waits for idle", () => {
    const calls: string[] = [];
    let idle!: () => void;
    whenIdle(
      {
        requestIdleCallback: (cb) => {
          idle = cb;
        },
        setTimeout: () => calls.push("timeout"),
      },
      () => calls.push("run"),
    );
    expect(calls).toEqual([]);
    idle();
    expect(calls).toEqual(["run"]);
  });
  it("falls back to a 200 ms timeout without requestIdleCallback", () => {
    const ms: number[] = [];
    whenIdle({ setTimeout: (_cb, n) => ms.push(n) }, () => {});
    expect(ms).toEqual([200]);
  });
  it("loads the thread only with the hero and a later line scene", () => {
    expect(needsThread(["signal", "state", "career", "agents", "title"])).toBe(true);
    expect(needsThread(["agents"])).toBe(false);
    expect(needsThread(["signal", "title"])).toBe(false);
    expect(needsThread(["work"])).toBe(false);
  });
});
