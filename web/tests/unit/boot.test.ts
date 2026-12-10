import { describe, expect, it } from "vitest";
import { memoLoader, needsThread, observeRoots, scenesToLoad, whenIdle } from "../../src/scenes/boot";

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
  it("imports a scene when its root nears the viewport", () => {
    let cb!: (e: { isIntersecting: boolean; target: unknown }[]) => void;
    let opts: { rootMargin?: string } | undefined;
    const seen: unknown[] = [];
    const released: unknown[] = [];
    const fake = function (c: typeof cb, o: typeof opts) {
      cb = c;
      opts = o;
      return { observe: (t: unknown) => seen.push(t), unobserve: (t: unknown) => released.push(t) };
    } as unknown as typeof IntersectionObserver;
    const near = { id: "near" };
    const far = { id: "far" };
    const started: unknown[] = [];
    observeRoots([near, far] as unknown as Element[], fake, (r) => started.push(r));
    expect(opts?.rootMargin).toBe("100% 0px");
    expect(seen).toEqual([near, far]);
    cb([
      { isIntersecting: false, target: far },
      { isIntersecting: true, target: near },
    ]);
    expect(started).toEqual([near]);
    expect(released).toEqual([near]);
  });
  it("loads the thread only with the hero and a later line scene", () => {
    expect(needsThread(["signal", "state", "career", "agents", "title"])).toBe(true);
    expect(needsThread(["agents"])).toBe(false);
    expect(needsThread(["signal", "title"])).toBe(false);
    expect(needsThread(["work"])).toBe(false);
  });
});

describe("memoLoader", () => {
  it("shares one in-flight import, and retries after a rejection", async () => {
    let calls = 0;
    const load = memoLoader({ a: () => (++calls === 1 ? Promise.reject(new Error("net")) : Promise.resolve("ok")) });
    const first = load("a");
    expect(load("a")).toBe(first);
    await expect(first).rejects.toThrow("net");
    await Promise.resolve();
    await expect(load("a")).resolves.toBe("ok");
    expect(calls).toBe(2);
  });
});
