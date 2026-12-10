import type { FrameInput } from "./engine";

/** a * b for column-major 3x3 matrices. */
export function mul3(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!;
  return o;
}

/** Frames that arrive while the GPU is busy fold into one: time and each slot's rigid rotation accumulate. */
export function fold(prev: FrameInput, next: FrameInput): FrameInput {
  next.dt += prev.dt;
  if (prev.a.index === next.a.index) next.a.delta = mul3(next.a.delta, prev.a.delta);
  if (prev.b.index === next.b.index) next.b.delta = mul3(next.b.delta, prev.b.delta);
  return next;
}
