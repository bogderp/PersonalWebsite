import { mulberry } from "./rand";
import type { Formation } from "./types";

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
  FIELD: 13,
  SKY: 14,
  CAR: 15,
  FIREWORK: 16,
  SKATE: 17,
  /** Static, worn in the rgb in aux xyz (a tone off the chapter pair: turf, lawn). */
  TINT: 18,
  /** Turns about a hub (the Centennial Wheel); see modes/rotate. */
  ROTATE: 19,
  /** Rides an L service's timetabled path; see modes/train. */
  TRAIN: 20,
  /** The fly-by helicopter: bobs, its rotor (u >= 0.5) spins; see modes/heli. */
  HELI: 21,
  /** Another pilot's helicopter: copies 22 to 22 + SKY_COPIES - 1, placed by uPeer; see modes/heli. */
  HELI_PEER: 22,
  /** A status light, amber or red turning green in a cycle; see modes/signal. Past the peer copies. */
  SIGNAL: 30,
  /** A Lakefront Trail cyclist: rider, bike or spark; see modes/bike. */
  BIKE: 31,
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
  /** `level` false keeps the field's own keep odds (a formation whose dust count is a live setting). */
  finish(level = true): Formation {
    if (level) this.levelField();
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
  // Every formation shows the same number of field points, so the page dust holds its density
  // through a morph: thin a surplus via u (the shader's keep odds), or recruit points if short.
  private levelField() {
    const want = Math.round(this.n * FIELD_SHARE);
    const isField = (i: number) => Math.floor(this.aux[i * 4 + 3]! + 1e-4) === MODE.FIELD;
    let have = 0;
    for (let i = 0; i < this.i; i++) if (isField(i)) have++;
    const r = mulberry(7);
    for (let tries = 0; have < want && tries < this.i * 4; tries++) {
      const i = Math.floor(r() * this.i);
      // A recruited firework point would leave a star short of a trail sample.
      if (isField(i) || Math.floor(this.aux[i * 4 + 3]! + 1e-4) === MODE.FIREWORK) continue;
      const o = i * 4;
      this.pos[o + 3] = Math.round((0.12 + r() * r() * 0.4) * 15) + Math.min(0.999, r());
      this.pos.fill(0, o, o + 3);
      this.aux.fill(0, o, o + 3);
      this.aux[o + 3] = MODE.FIELD + 0.999;
      have++;
    }
    const keep = Math.min(0.999, want / Math.max(1, have));
    for (let i = 0; i < this.i; i++) if (isField(i)) this.aux[i * 4 + 3] = MODE.FIELD + keep;
  }
}

export const FIELD_SHARE = 0.07;
