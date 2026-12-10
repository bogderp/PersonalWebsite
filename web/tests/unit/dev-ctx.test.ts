import { describe, expect, it, vi } from "vitest";
import { devCtx } from "../../src/particles/dev";
import type { FormationDef } from "../../src/particles/types";

const mk = (data?: string): FormationDef => ({
  build: () => ({ pos: new Float32Array(), aux: new Float32Array() }),
  view: { w: 1, h: 1, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  ...(data ? { data } : {}),
});

describe("devCtx", () => {
  it("fetches the data a formation declares", async () => {
    const buf = new ArrayBuffer(8);
    const fetcher = vi.fn(async () => ({ ok: true, arrayBuffer: async () => buf }) as Response);
    const ctx = await devCtx(mk("/d/x.bin"), 3, fetcher);
    expect(fetcher).toHaveBeenCalledWith("/d/x.bin");
    expect(ctx).toEqual({ focus: 3, data: buf });
  });
  it("does not fetch when the formation has no data", async () => {
    const fetcher = vi.fn();
    expect(await devCtx(mk(), undefined, fetcher as never)).toEqual({});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("throws a clear error when the data request fails", async () => {
    const fetcher = vi.fn(async () => ({ ok: false, status: 404 }) as Response);
    await expect(devCtx(mk("/d/x.bin"), undefined, fetcher)).rejects.toThrow("/d/x.bin failed to load (404)");
  });
});
