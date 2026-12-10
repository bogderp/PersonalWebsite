import type { Rand, Writer } from "../writer";

// Dust kept inside the formation's own box: the shared Writer.dust spans the whole page and
// would blow the view bounds the director fits to.
export function boxDust(w: Writer, r: Rand, count: number, hx: number, hy: number, zNear: number, zFar: number) {
  for (let k = 0; k < count; k++) {
    w.put((r() * 2 - 1) * hx, (r() * 2 - 1) * hy, zFar + r() * (zNear - zFar), r(), 0.05 + r() * r() * 0.35);
  }
}
