import { describe, expect, it } from "vitest";
import type { FrameInput, Side } from "../../src/particles/engine";
import { fold, mul3 } from "../../src/particles/fold";

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// Ry(t), column-major.
const ry = (t: number) => new Float32Array([Math.cos(t), 0, -Math.sin(t), 0, 1, 0, Math.sin(t), 0, Math.cos(t)]);
const side = (index: number, delta: Float32Array) => ({ index, delta }) as unknown as Side;
const frame = (dt: number, a: Side, b: Side) => ({ dt, a, b }) as unknown as FrameInput;
const close = (m: Float32Array, want: Float32Array) => [...m].forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 5));

describe("fold", () => {
  it("multiplies column-major matrices", () => {
    close(mul3(ry(0.3), ry(0.4)), ry(0.7));
    close(mul3(ry(0.3), new Float32Array(I)), ry(0.3));
  });

  it("sums dt and composes the rotation of a slot that stayed put", () => {
    const f = fold(frame(0.016, side(1, ry(0.1)), side(2, ry(0.2))), frame(0.02, side(1, ry(0.3)), side(2, ry(0.5))));
    expect(f.dt).toBeCloseTo(0.036, 6);
    close(f.a.delta, ry(0.4));
    close(f.b.delta, ry(0.7));
  });

  it("keeps the newer delta when a side moved to another slot", () => {
    const f = fold(frame(0.016, side(1, ry(0.1)), side(2, ry(0.2))), frame(0.016, side(3, ry(0.3)), side(2, ry(0.5))));
    close(f.a.delta, ry(0.3));
    close(f.b.delta, ry(0.7));
  });

  it("composes each model's own rotation on a grouped slot", () => {
    const cells = (t: number[]) => Float32Array.from(t.flatMap((x) => [...ry(x)]));
    const g = (d: Float32Array, c: Float32Array) => ({ index: 1, delta: d, cellDelta: c }) as unknown as Side;
    const f = fold(frame(0.016, g(ry(0), cells([0.1, 0, 0])), side(2, ry(0))), frame(0.016, g(ry(0), cells([0.2, 0, 0.3])), side(2, ry(0))));
    close(f.a.cellDelta!.subarray(0, 9), ry(0.3));
    close(f.a.cellDelta!.subarray(9, 18), ry(0));
    close(f.a.cellDelta!.subarray(18, 27), ry(0.3));
  });
});
