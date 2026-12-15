import { describe, expect, it } from "vitest";
import { BuildCache, changedDots, GPU_SLOTS, GpuSlots } from "../../src/particles/builds";
import type { Formation } from "../../src/particles/types";

const f = (): Formation => ({ pos: new Float32Array(4), aux: new Float32Array(4) });
const cpuOf = (...keys: string[]) => new Map(keys.map((k) => [k, f()]));
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("GpuSlots", () => {
  it("has at most 6 slots and refuses to evict a protected key", () => {
    const uploads: number[] = [];
    const slots = new GpuSlots((s) => uploads.push(s));
    const keys = Array.from({ length: 8 }, (_, i) => `k${i}`);
    const cpu = cpuOf(...keys);
    for (let i = 0; i < GPU_SLOTS; i++) {
      slots.begin(i + 1);
      expect(slots.slotFor(keys[i]!, cpu, [])).toBe(i);
    }
    slots.begin(10);
    expect(slots.slotFor("k6", cpu, keys.slice(0, 6))).toBe(-1);
    expect(Math.max(...uploads)).toBe(GPU_SLOTS - 1);
  });
  it("evicts the least recently used slot that is not kept", () => {
    const slots = new GpuSlots(() => {});
    const keys = ["a", "b", "c", "d", "e", "f", "g"];
    const cpu = cpuOf(...keys);
    for (let i = 0; i < 6; i++) {
      slots.begin(i + 1);
      slots.slotFor(keys[i]!, cpu, []);
    }
    slots.begin(20);
    slots.slotFor("a", cpu, []); // touch a: b is now the oldest
    slots.begin(21);
    expect(slots.slotFor("g", cpu, ["c"])).toBe(1);
    expect(slots.keys[1]).toBe("g");
    expect(slots.seen[1]).toBe(-10);
  });
  it("uploads at most one formation per frame", () => {
    let uploads = 0;
    const slots = new GpuSlots(() => uploads++);
    const cpu = cpuOf("a", "b");
    slots.begin(1);
    expect(slots.slotFor("a", cpu, [])).toBe(0);
    expect(slots.slotFor("b", cpu, [])).toBe(-1);
    expect(uploads).toBe(1);
    slots.begin(2);
    expect(slots.slotFor("b", cpu, [])).toBe(1);
    expect(uploads).toBe(2);
  });
  it("re-uploads a released key", () => {
    let uploads = 0;
    const slots = new GpuSlots(() => uploads++);
    const cpu = cpuOf("a");
    slots.begin(1);
    slots.slotFor("a", cpu, []);
    slots.release("a");
    slots.begin(2);
    expect(slots.slotFor("a", cpu, [])).toBe(0);
    expect(uploads).toBe(2);
  });
  it("does not upload a key whose CPU buffer is not built", () => {
    const slots = new GpuSlots(() => {
      throw new Error("no upload expected");
    });
    slots.begin(1);
    expect(slots.slotFor("a", new Map(), [])).toBe(-1);
  });
  it("flags only reupload as replacing the resident buffer", () => {
    const seen: [string, boolean][] = [];
    const slots = new GpuSlots((_s, _f, k, replaced) => seen.push([k, replaced]));
    const cpu = cpuOf("a");
    slots.begin(1);
    slots.slotFor("a", cpu, []);
    slots.begin(2);
    slots.reupload("a", cpu);
    expect(seen).toEqual([["a", false], ["a", true]]);
  });
});

describe("changedDots", () => {
  it("marks dots whose pos or aux differ", () => {
    const a: Formation = { pos: new Float32Array(12), aux: new Float32Array(12) };
    const b: Formation = { pos: a.pos.slice(), aux: a.aux.slice() };
    b.pos[5] = 1;
    b.aux[11] = 2;
    expect([...changedDots(a, b)]).toEqual([0, 255, 255]);
  });
});

describe("BuildCache", () => {
  it("builds each key once and caches the CPU buffer", async () => {
    const calls: string[] = [];
    const c = new BuildCache(async (k) => (calls.push(k), f()), f);
    c.plan(["a", "b"]);
    await tick();
    c.plan(["a", "b"]);
    await tick();
    expect(calls.sort()).toEqual(["a", "b"]);
    expect([...c.cpu.keys()].sort()).toEqual(["a", "b"]);
  });
  it("runs at most `max` builds at once, in priority order", async () => {
    const started: string[] = [];
    const done: (() => void)[] = [];
    const c = new BuildCache((k) => new Promise((r) => (started.push(k), done.push(() => r(f())))), f, 2);
    c.plan(["a", "b", "c"]);
    expect(started).toEqual(["a", "b"]);
    done[0]!();
    await tick();
    expect(started).toEqual(["a", "b", "c"]);
  });
  it("drops buffers outside the plan and ignores late results for dropped keys", async () => {
    let finish!: () => void;
    const c = new BuildCache(
      (k) => (k === "slow" ? new Promise((r) => (finish = () => r(f()))) : Promise.resolve(f())),
      f,
    );
    c.plan(["a", "slow"]);
    await tick();
    c.plan(["b"]);
    finish();
    await tick();
    expect([...c.cpu.keys()]).toEqual(["b"]);
  });
  it("caches the fallback when a build throws", async () => {
    const fb = f();
    const c = new BuildCache(async () => {
      throw new Error("x");
    }, () => fb);
    c.plan(["a"]);
    await tick();
    expect(c.cpu.get("a")).toBe(fb);
  });
  it("rebuilds an invalidated key", async () => {
    let calls = 0;
    const c = new BuildCache(async () => (calls++, f()), f);
    c.plan(["a"]);
    await tick();
    c.invalidate("a");
    c.plan(["a"]);
    await tick();
    expect(calls).toBe(2);
  });
  it("refresh keeps the old buffer cached, coalesces mid-build refreshes and drops the stale result", async () => {
    let calls = 0;
    const c = new BuildCache(async () => ({ ...f(), pos: new Float32Array([++calls, 0, 0, 0]) }), f);
    c.plan(["a"]);
    await tick();
    const old = c.cpu.get("a");
    c.refresh("a");
    c.refresh("a");
    expect(c.cpu.get("a")).toBe(old);
    expect(c.isStale("a")).toBe(true);
    await tick();
    await tick();
    expect(c.isStale("a")).toBe(false);
    expect(c.cpu.get("a")!.pos[0]).toBe(3);
    expect(calls).toBe(3);
  });
});
