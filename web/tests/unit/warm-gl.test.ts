import { afterEach, describe, expect, it, vi } from "vitest";
import { warmGl } from "../../src/particles/warm-gl";

class SilentWorker {
  static last: SilentWorker | undefined;
  onmessage: (() => void) | null = null;
  onerror: ((e: { preventDefault(): void }) => void) | null = null;
  terminate = vi.fn();
  constructor() {
    SilentWorker.last = this;
  }
}

describe("warmGl", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives up after 1 s when the worker never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", SilentWorker);
    let done = false;
    void warmGl().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(SilentWorker.last!.terminate).toHaveBeenCalled();
  });

  it("resolves on a worker error without letting it reach the console", async () => {
    vi.stubGlobal("Worker", SilentWorker);
    const p = warmGl();
    const preventDefault = vi.fn();
    SilentWorker.last!.onerror!({ preventDefault });
    await p;
    expect(preventDefault).toHaveBeenCalled();
    expect(SilentWorker.last!.terminate).toHaveBeenCalled();
  });
});
