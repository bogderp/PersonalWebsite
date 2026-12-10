import { mulberry, type Rand } from "./rand";
import type { Formation } from "./types";

export { gauss, mulberry, type Rand } from "./rand";

export const MODE = {
  STATIC: 0,
  FLOW: 1,
  DRAW: 2,
  TILE: 3,
  CURVE: 4,
  ORBIT: 5,
  SHIMMER: 6,
  TRAVEL: 7,
  SEQUENCE: 8,
  FALL: 9,
  PULSE: 10,
  FOUNTAIN: 11,
  SPRAY: 12,
} as const;

export class Writer {
  pos: Float32Array;
  aux: Float32Array;
  i = 0;
  constructor(public n: number) {
    this.pos = new Float32Array(n * 4);
    this.aux = new Float32Array(n * 4);
  }
  get full() {
    return this.i >= this.n;
  }
  put(x: number, y: number, z: number, hue: number, bright: number, mode = 0, u = 0, ax = 0, ay = 0, az = 0) {
    if (this.i >= this.n) return;
    const o = this.i * 4;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.pos[o + 3] = Math.round(Math.min(1, Math.max(0, bright)) * 15) + Math.min(0.999, Math.max(0, hue));
    this.aux[o] = ax;
    this.aux[o + 1] = ay;
    this.aux[o + 2] = az;
    this.aux[o + 3] = mode + Math.min(0.999, Math.max(0, u));
    this.i++;
  }
  // Ambient dust keeps the frame alive around every formation.
  dust(r: Rand, count: number, spread = 1) {
    for (let k = 0; k < count; k++) {
      this.put((r() * 2 - 1) * 13 * spread, (r() * 2 - 1) * 7.5 * spread, -2 - r() * 9, r(), 0.05 + r() * r() * 0.35);
    }
  }
  finish(): Formation {
    // Shuffle so per-particle stagger and dust are spread across the whole texture.
    const r = mulberry(99);
    const { pos, aux } = this;
    for (let k = this.i - 1; k > 0; k--) {
      const j = Math.floor(r() * (k + 1));
      for (let c = 0; c < 4; c++) {
        const a = k * 4 + c;
        const b = j * 4 + c;
        [pos[a], pos[b]] = [pos[b]!, pos[a]!];
        [aux[a], aux[b]] = [aux[b]!, aux[a]!];
      }
    }
    return { pos, aux };
  }
}
