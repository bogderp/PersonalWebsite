import { describe, expect, it } from "vitest";
import { memoLoader, whenIdle } from "../../src/scenes/boot";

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
