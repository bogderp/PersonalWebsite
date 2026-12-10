import { describe, expect, it } from "vitest";
import type { StoryApi } from "../../src/particles";
import { bootStory, memoLoader, whenIdle, type StoryEnv } from "../../src/scenes/boot";

describe("boot", () => {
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

function env(o: Partial<StoryEnv> & { reduced?: boolean } = {}) {
  const { reduced, ...rest } = o;
  const dataset: Record<string, string | undefined> = { gl: reduced ? undefined : "pending" };
  const loads: string[] = [];
  const listeners: (() => void)[] = [];
  const mq = { matches: !!reduced, addEventListener: (_: "change", f: () => void) => listeners.push(f) };
  const e: StoryEnv = {
    root: { dataset },
    reducedMotion: mq,
    hasWebGL2: true,
    whenIdle: (f) => f(),
    warm: async () => {},
    load: async () => {
      loads.push("director");
      return { startStory: async () => ({}) as StoryApi };
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    onReady: () => {},
    closeSheetOnLink: () => {},
    ...rest,
  };
  return { e, dataset, loads, mq, listeners };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("bootStory", () => {
  it("loads nothing under reduced motion and marks data-gl off without WebGL2", async () => {
    const a = env({ reduced: true });
    bootStory(a.e);
    await flush();
    expect(a.loads).toEqual([]);
    expect(a.dataset.gl).toBeUndefined();
    const b = env({ hasWebGL2: false });
    bootStory(b.e);
    await flush();
    expect(b.loads).toEqual([]);
    expect(b.dataset.gl).toBe("off");
  });
  it("starts the story once reduced motion stops matching", async () => {
    const a = env({ reduced: true });
    bootStory(a.e);
    a.mq.matches = false;
    a.listeners.forEach((f) => f());
    a.listeners.forEach((f) => f());
    await flush();
    expect(a.loads).toEqual(["director"]);
    expect(a.dataset.gl).toBe("pending");
  });
  it("marks data-gl off when the import rejects or no ready event comes in 8 s", async () => {
    const a = env({
      load: async () => {
        throw new Error("chunk");
      },
    });
    bootStory(a.e);
    await flush();
    expect(a.dataset.gl).toBe("off");
    let fire: (() => void) | undefined;
    let ms = 0;
    const b = env({
      setTimeout: (f, n) => {
        fire = f;
        ms = n;
        return 1;
      },
      load: () => new Promise(() => {}),
    });
    bootStory(b.e);
    await flush();
    expect(ms).toBe(8000);
    fire!();
    expect(b.dataset.gl).toBe("off");
  });
});
