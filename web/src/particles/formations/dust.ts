import type { Rand, Writer } from "../writer";

// One dust point in an elliptical range (rx, ry). Rejection against exp(-2d^3) gives a flat core and a
// soft edge, so a uniform box outline never shows; the tail runs to 1.4x the range.
export function softPoint(r: Rand, rx: number, ry: number): [number, number] {
  for (;;) {
    const x = (r() * 2 - 1) * rx * 1.4;
    const y = (r() * 2 - 1) * ry * 1.4;
    if (r() <= Math.exp(-2 * Math.hypot(x / rx, y / ry) ** 3)) return [x, y];
  }
}

export function softDust(w: Writer, r: Rand, count: number, rx: number, ry: number, zNear: number, zFar: number) {
  for (let k = 0; k < count; k++) {
    const [x, y] = softPoint(r, rx, ry);
    w.put(x, y, zFar + r() * (zNear - zFar), r(), 0.05 + r() * r() * 0.35);
  }
}
