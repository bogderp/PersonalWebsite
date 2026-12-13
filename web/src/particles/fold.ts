import type { FrameInput, Side } from "./engine";

/** a * b for column-major 3x3 matrices. */
export function mul3(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!;
  return o;
}

function foldSide(prev: Side, next: Side) {
  next.delta = mul3(next.delta, prev.delta);
  const p = prev.cellDelta, n = next.cellDelta;
  if (!p || !n) return;
  const o = new Float32Array(27);
  for (let c = 0; c < 27; c += 9) o.set(mul3(n.subarray(c, c + 9), p.subarray(c, c + 9)), c);
  next.cellDelta = o;
}

/** Frames that arrive while the GPU is busy fold into one: time and each slot's rigid rotation accumulate. */
export function fold(prev: FrameInput, next: FrameInput): FrameInput {
  next.dt += prev.dt;
  if (prev.a.index === next.a.index) foldSide(prev.a, next.a);
  if (prev.b.index === next.b.index) foldSide(prev.b, next.b);
  return next;
}
