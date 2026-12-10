import type { Rand, Writer } from "../writer";

// One dust point in an elliptical range (rx, ry). Rejection against exp(-2d^3) gives a flat core and a
// soft edge, so a uniform box outline never shows; the tail is cut at 1.4x the range.
export function softPoint(r: Rand, rx: number, ry: number): [number, number] {
  for (;;) {
    const x = (r() * 2 - 1) * rx * 1.4;
    const y = (r() * 2 - 1) * ry * 1.4;
    const d = Math.hypot(x / rx, y / ry);
    if (d <= 1.4 && r() <= Math.exp(-2 * d ** 3)) return [x, y];
  }
}

export function softDust(w: Writer, r: Rand, count: number, rx: number, ry: number, zNear: number, zFar: number) {
  for (let k = 0; k < count; k++) {
    const [x, y] = softPoint(r, rx, ry);
    w.put(x, y, zFar + r() * (zNear - zFar), r(), 0.05 + r() * r() * 0.35);
  }
}

// A rotating formation's dust, tail included, must stay well inside the camera orbit (camZ 15.9).
export const ROT_RANGE = 5.6;
export const rot = (range: number) => Math.min(range, ROT_RANGE);
