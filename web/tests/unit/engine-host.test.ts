import { afterEach, describe, expect, it, vi } from "vitest";
import type { FrameInput } from "../../src/particles/engine";

vi.mock("../../src/particles/engine", () => ({
  Engine: class {
    simulated = true;
    timed = false;
    takeGpu = () => -1;
    uploads = 0;
    stepped = 0;
    frame() {}
  },
}));

// Wires the real host to the real worker module; `vsync` runs the worker's pending animation frame.
async function connect() {
  let raf: ((now: number) => void) | null = null;
  let host: ((e: { data: unknown }) => void) | null = null;
  const scope = {
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage: (data: unknown) => host?.({ data }),
    requestAnimationFrame: (cb: (now: number) => void) => ((raf = cb), 1),
    close() {},
  };
  vi.stubGlobal("self", scope);
  vi.resetModules();
  await import("../../src/particles/engine.worker");
  vi.stubGlobal(
    "Worker",
    class {
      onerror = null;
      set onmessage(f: (e: { data: unknown }) => void) {
        host = f;
      }
      postMessage(data: unknown) {
        scope.onmessage!({ data });
      }
      terminate() {}
    },
  );
  const canvas = { transferControlToOffscreen: () => ({ addEventListener() {} }) } as unknown as HTMLCanvasElement;
  const { remoteEngine } = await import("../../src/particles/engine-host");
  const engine = await remoteEngine(canvas, { size: 192, simulate: true, theme: "dark" }, { onFrame() {}, onFail() {} });
  let t = 0;
  const vsync = () => {
    const cb = raf;
    raf = null;
    cb?.((t += 16));
  };
  return { engine, vsync };
}

afterEach(() => vi.unstubAllGlobals());

describe("remote engine drawn()", () => {
  it("waits for the worker's next animation frame, not just the one that drew", async () => {
    const { engine, vsync } = await connect();
    const f = { a: { index: 0 }, b: { index: 0 }, dt: 0.016 } as unknown as FrameInput;
    engine.frame(f);
    let done = false;
    void engine.drawn!().then(() => (done = true));
    vsync();
    await Promise.resolve();
    expect(done, "drawn but not yet taken by the compositor").toBe(false);
    engine.frame({ ...f });
    vsync();
    await Promise.resolve();
    expect(done).toBe(true);
  });
});
