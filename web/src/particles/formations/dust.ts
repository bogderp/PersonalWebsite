import type { Rand } from "../rand";
import { MODE, type Writer } from "../writer";

// Field dust is placed by the shader across the whole viewport, so it stays put while formations change.
export function pageDust(w: Writer, r: Rand, count: number) {
  for (let k = 0; k < count; k++) w.put(0, 0, 0, r(), 0.12 + r() * r() * 0.4, MODE.FIELD, 1);
}
