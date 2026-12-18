import { thinkingState, type ThinkingEvent, type ThinkingState } from "../../chat/thinking-state";
import type { Formation, FormationDef } from "../types";

// The thinking scene is laid out in CSS px about the canvas centre (y up), so rows of dots land on device pixels.
export const CAP = 8;
const ROWS = 5;
const STEP = 4.5;
const DELTA = 60;
const TWO_PI = Math.PI * 2;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const fract = (x: number) => x - Math.floor(x);
const hash = (k: number, s: number) => fract(Math.sin(k * 12.9898 + s * 78.233) * 43758.5453);
const bump = (e: number, rise: number, fall: number) => ease(e / rise) * (1 - ease((e - rise) / fall));

// Note slots as angle and radial fraction; the bottom is kept clear where the answer rope leaves.
const ANG = [75, 200, 325, 15, 40, 105, 130, 155, 175, 230, 255, 280, 300, 350, 355];
const BASE = ANG.map((deg, i) => ({ a: (deg * Math.PI) / 180, f: i < 3 ? 0.95 : i % 2 ? 1.1 : 0.7 }));
const NOTE_W = 64;
const NOTE_PAD = 36;

const FIB: [number, number, number][] = [];
for (let i = 0; i < 1400; i++) {
  const y = 1 - (2 * (i + 0.5)) / 1400;
  const r = Math.sqrt(1 - y * y);
  const th = i * 2.39996323;
  FIB.push([Math.cos(th) * r, y, Math.sin(th) * r]);
}

const persp = (z: number) => 1 / (1 - 0.22 * z);
const spinXY = (x: number, y: number, z: number, ry: number, rx: number): [number, number, number] => {
  const x1 = x * Math.cos(ry) + z * Math.sin(ry);
  const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
  return [x1, y * Math.cos(rx) - z1 * Math.sin(rx), y * Math.sin(rx) + z1 * Math.cos(rx)];
};

interface OrbState {
  T: number;
  abs: number;
  pulse: number;
  gS: number;
  grow: number;
  bm: number;
}
interface Source {
  at: number;
  id: string;
}

/** Drawn from real chat events: each `source` pulls a note's rope, each `text` kicks the orb, `done` settles. */
export class ThinkingScene {
  T = 0;
  readonly sources: Source[] = [];
  private events: ThinkingEvent[] = [];
  private state: ThinkingState = { phase: "waiting", cited: [] };
  private textAt = Infinity;
  private lastTextAt = -Infinity;
  private doneAt = Infinity;
  private exitAt = Infinity;
  private W = 1;
  private H = 1;
  private dpr = 1;
  private ks = 1;
  private docs: [number, number][] = [];
  private orb: 0 | 1;
  private pos: Float32Array = new Float32Array(0);
  private cur = 0;
  private lim = 0;
  private gain = 1;
  private seed: number;
  private nLead = 0;
  private P = 0;
  private dd = 0;
  private Pn = 0;
  private docStart = 0;
  private dustStart = 0;

  constructor(readonly N: number, seed: number, readonly backdrop = false) {
    this.seed = seed >>> 0 || 1;
    this.orb = this.seed % 2 === 0 ? 0 : 1;
    const A = Math.min(N, 320 * 320);
    this.nLead = Math.floor(A * 0.14);
    this.P = Math.floor(A * 0.1);
    this.dd = Math.floor(A * 0.022);
    this.Pn = Math.floor((3 * this.P) / CAP);
    this.docStart = this.nLead + 4 * this.P;
    this.dustStart = this.docStart + BASE.length * this.dd;
    this.pos = new Float32Array(N * 4);
  }

  get phase(): ThinkingState["phase"] {
    return this.state.phase;
  }
  get lastSourceAt(): number {
    return this.sources.length ? this.sources[this.sources.length - 1]!.at : -1;
  }
  get orbKind(): "globe" | "core" {
    return this.orb === 0 ? "globe" : "core";
  }
  /** True once `close()` has faded everything out. */
  get gone(): boolean {
    return this.exit >= 1;
  }
  /** 0..1 through the closing fade. */
  get exit(): number {
    return ease((this.T - this.exitAt) / 450);
  }

  layout(w: number, h: number, dpr: number): void {
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.place();
  }

  push(e: ThinkingEvent): void {
    this.events.push(e);
    this.state = thinkingState(this.events);
    if (e.type === "source" && this.sources.length < CAP && !this.sources.some((s) => s.id === e.doc_id))
      this.sources.push({ at: this.T, id: e.doc_id });
    if (e.type === "text") {
      if (this.textAt === Infinity) this.textAt = this.T;
      this.lastTextAt = this.T;
    }
    if (this.state.phase === "settled") {
      if (this.doneAt === Infinity) this.doneAt = this.T;
    } else this.doneAt = Infinity;
  }

  /** The turn is over and the text is shown: everything fades. */
  close(): void {
    if (this.exitAt === Infinity) this.exitAt = this.T;
    if (this.doneAt === Infinity) this.doneAt = this.T;
  }

  step(dtMs: number): void {
    this.T += dtMs;
  }

  // Cited notes take slots in arrival order, drawn from a seeded shuffle, apart from each other and from the bottom.
  private place(): void {
    const Rx = Math.max(40, this.W / 2 - NOTE_W / 2 - 8);
    const Ry = Math.max(40, this.H / 2 - NOTE_PAD);
    // The lens takes under half the room, leaving the notes far enough out for a rope to read.
    const fit = (f: number) => (f * Math.min(Rx, Ry * 0.9) - 19) / 94;
    this.ks = Math.max(0.45, Math.min(1, fit(0.45)), this.ksMax() > 1 ? Math.min(this.ksMax(), fit(0.65)) : 0);
    const reach = this.lensOuter() + 48;
    let st = this.seed;
    const rnd = () => (st = (Math.imul(st, 1664525) + 1013904223) >>> 0) / 4294967296;
    const idx = BASE.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j]!, idx[i]!];
    }
    const pos = BASE.map((b) => ({ a: b.a + (rnd() - 0.5) * 0.28, f: b.f * (1 + (rnd() - 0.5) * 0.24) }));
    const ok = (i: number) =>
      (Math.sin(pos[i]!.a) > -0.8 || Math.abs(Math.cos(pos[i]!.a)) > 0.45) && !(this.backdrop && this.nearAnswer(pos[i]!.a));
    const pick: number[] = [];
    for (const i of idx) {
      if (pick.length === CAP) break;
      if (!ok(i)) continue;
      const apart = pick.every((j) => Math.abs(Math.atan2(Math.sin(pos[i]!.a - pos[j]!.a), Math.cos(pos[i]!.a - pos[j]!.a))) > 0.7);
      if (apart) pick.push(i);
    }
    for (const i of idx) if (pick.length < 3 && !pick.includes(i)) pick.push(i);
    const order = [...pick, ...idx.filter((i) => !pick.includes(i))];
    this.docs = order.map((i) => {
      const p = pos[i]!;
      const rf = 0.72 + 0.28 * clamp01((p.f - 0.7) / 0.52);
      const x = Rx * rf * Math.cos(p.a);
      const y = Ry * rf * Math.sin(p.a);
      const d = Math.hypot(x, y);
      return d < reach ? [(x / d) * reach, (y / d) * reach] : [x, y];
    });
  }

  // Backdrop: the answer cards sit on the left, so the answer rope leaves the orb leftward, slightly down.
  private answerAngle(): number {
    return this.backdrop ? Math.PI + 0.18 : -Math.PI / 2;
  }
  private nearAnswer(a: number): boolean {
    return Math.abs(Math.atan2(Math.sin(a - this.answerAngle()), Math.cos(a - this.answerAngle()))) < 0.55;
  }
  /** The answer rope's endpoints in scene px (y up): from the lens edge out to the canvas edge. */
  answerRope(): { from: [number, number]; to: [number, number] } {
    const a = this.answerAngle();
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const r0 = this.lensOuter() - 4;
    const t = Math.min(ux ? (this.W / 2 - 1) / Math.abs(ux) : Infinity, uy ? (this.H / 2 - 1) / Math.abs(uy) : Infinity);
    return { from: [ux * r0, uy * r0], to: [ux * t, uy * t] };
  }

  /** Backdrop only: the orb grows with width (1x up to 720px, 2x from 1440px) so it reads at desktop size. */
  private ksMax(): number {
    return this.backdrop ? Math.max(1, Math.min(2, this.W / 720)) : 1;
  }
  private orbBase(): number {
    return 30 * (this.ks > 1 ? this.ks : 0.6 + 0.4 * this.ks);
  }
  private lensOuter(): number {
    return Math.max(118 * 0.8 * this.ks, this.orbBase() * 1.3 + 22) + 20;
  }

  // ---- crisp dot writer: the CPU owns every dot each frame, on device-pixel centres ----
  private put(i: number, x: number, y: number, b: number, hue: number): void {
    const o = i * 4;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = 0;
    this.pos[o + 3] = Math.round(clamp01(b) * 15) + Math.min(0.999, Math.max(0, hue));
  }
  private begin(start: number, n: number): void {
    this.cur = start;
    this.lim = start + n;
  }
  private finish(): void {
    while (this.cur < this.lim) this.put(this.cur++, 0, -4000, 0, 0);
  }
  private dot(x: number, y: number, b: number, hue: number): void {
    b *= this.gain;
    if (this.cur >= this.lim || b < 0.04) return;
    const d = this.dpr;
    const u = Math.floor(this.W * d / 2 + x * d) + 0.5;
    const v = Math.floor(this.H * d / 2 - y * d) + 0.5;
    this.put(this.cur++, (u - (this.W * d) / 2) / d, ((this.H * d) / 2 - v) / d, Math.min(1, 0.3 + 0.8 * b), hue);
  }
  private ring(cx: number, cy: number, R: number, S: number, ph: number, sweep: number, b: number, hue: number): void {
    const n = Math.max(8, Math.round((TWO_PI * R) / S));
    const m = Math.floor(n * sweep);
    for (let i = 0; i < m; i++) {
      const a = ph + (i / n) * TWO_PI;
      this.dot(cx + Math.cos(a) * R, cy + Math.sin(a) * R, b, hue);
    }
  }
  private dot3(cx: number, cy: number, R: number, x: number, y: number, z: number, b: number, hue: number, depth = 0.7): void {
    const p = persp(z);
    const f = (z + 1) / 2;
    this.dot(cx + x * R * p, cy + y * R * p, b * (1 - depth + depth * f), hue + 0.1 * (1 - f));
  }
  private circle3(cx: number, cy: number, R: number, r: number, grow: number, rx: number, ry: number, rz: number, b: number, hue: number, depth: number, S = 5): void {
    const n = Math.max(10, Math.round((TWO_PI * r * R) / S));
    for (let i = 0; i < n * grow; i++) {
      const a = (i / n) * TWO_PI;
      let x = Math.cos(a) * r;
      let y = Math.sin(a) * r;
      let z = 0;
      [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
      [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
      [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
      this.dot3(cx, cy, R, x, y, z, b, hue, depth);
    }
  }

  // Dots at equal arc length along a straight segment, marching toward its end; two strands twist into a rope.
  private rope(ax: number, ay: number, bx: number, by: number, hi: number, o: { braid: number; b: number; h0: number; h1: number; speed: number; chunk: number }): void {
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 1) return;
    const ux = (bx - ax) / L;
    const uy = (by - ay) / L;
    const S = 6;
    const d = o.speed * this.T;
    const q0 = Math.floor(d / S);
    const off = d - q0 * S;
    for (let j = 0; ; j++) {
      const s = off + j * S;
      if (s > L) break;
      const f = s / L;
      if (f > hi) continue;
      const th = s * 0.11 + this.T * 0.004;
      const w = o.braid * Math.sin(Math.PI * f) * Math.cos(th);
      const fade = Math.min(1, f / 0.08, (hi - f) / 0.08);
      const bb = o.b * ((j - q0) % o.chunk === 0 ? 1 : 0.55) * (0.5 + 0.5 * fade);
      const hue = o.h0 + (o.h1 - o.h0) * f;
      const x = ax + ux * s;
      const y = ay + uy * s;
      const sn = Math.sin(th);
      this.dot(x - uy * w, y + ux * w, bb * (0.75 + 0.25 * sn), hue);
      this.dot(x + uy * w, y - ux * w, bb * (0.75 - 0.25 * sn), hue);
    }
  }

  private noteRow(d: number, r: number): number {
    return Math.floor(r === 0 ? 22 : 26 + 34 * hash(d * 7 + r, 9));
  }
  // The note's text dot nearest (x, y): a box edge could land in a gap between rows of unequal length.
  private anchor(d: number, x: number, y: number): [number, number] {
    const c = this.docs[d]!;
    let best: [number, number] = [c[0], c[1]];
    let bd = Infinity;
    for (let r = 0; r < ROWS; r++) {
      const n = Math.floor(this.noteRow(d, r) / STEP);
      for (let i = 0; i < n; i++) {
        const px = c[0] - 32 + i * STEP;
        const py = c[1] + (r - 2) * 11;
        const dd = (px - x) ** 2 + (py - y) ** 2;
        if (dd < bd) {
          bd = dd;
          best = [px, py];
        }
      }
    }
    return best;
  }

  private notes(nf: number): void {
    const T = this.T;
    for (let d = 0; d < BASE.length; d++) {
      this.begin(this.docStart + d * this.dd, this.dd);
      const src = this.sources[d];
      const cited = !!src;
      const at = src ? src.at : 0;
      const hold = cited ? ease((T - at) / 300) : 0;
      const flare = cited && T > at ? Math.exp(-(T - at) / 600) : 0;
      const b = ((cited ? 0.36 : 0.28) + hold * 0.42 + flare * 0.2) * nf;
      const c = this.docs[d]!;
      for (let r = 0; r < ROWS; r++) {
        const n = Math.floor(this.noteRow(d, r) / STEP);
        // A cited note is fully typed before its rope leaves it, even for an early pull.
        const t0 = Math.min(80 + d * 12 + r * 35, cited ? at - 350 : 1e9);
        const shown = Math.floor((n + 1) * ease((T - t0) / 260));
        for (let i = 0; i < Math.min(n, shown); i++)
          this.dot(c[0] - 32 + i * STEP, c[1] + (r - 2) * 11, r === 0 ? b * 1.25 : b, cited && hold > 0 ? 0.3 : 0.6);
      }
      if (cited && T > at) {
        const e = ease((T - at) / 350);
        const k = 1 + 0.4 * (1 - e);
        const hw = 40 * k;
        const hh = 32 * k;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
          for (let i = 0; i < 5; i++) {
            this.dot(c[0] + sx * hw - sx * i * STEP, c[1] + sy * hh, 0.85 * e * nf, 0.3);
            if (i) this.dot(c[0] + sx * hw, c[1] + sy * hh - sy * i * STEP, 0.85 * e * nf, 0.3);
          }
      }
      this.finish();
    }
  }

  private orbGlobe(R: number, o: OrbState): void {
    const ry = o.T * 0.0005 * (1 + o.gS);
    const rx = 0.4;
    // A uniform subsample of the lattice, so the whole sphere is lit at any radius.
    const m = Math.min(FIB.length, (4 * Math.PI * R * R) / 26);
    const n = Math.floor(m * o.grow);
    for (let i = 0; i < n; i++) {
      const f = FIB[Math.floor((i * FIB.length) / m)]!;
      const [x, y, z] = spinXY(f[0], f[1], f[2], ry, rx);
      let b = 0.5;
      for (let s = 0; s < this.sources.length; s++) {
        const e = (o.T - this.sources[s]!.at - 550) / 1100;
        if (e < 0 || e > 1) continue;
        const v = this.arrival(s);
        const ang = Math.acos(Math.max(-1, Math.min(1, x * v[0] + y * v[1] + z * v[2])));
        b += 0.9 * Math.exp(-(((ang - e * 3.2) / 0.28) ** 2)) * (1 - e);
      }
      this.dot3(0, 0, R, x, y, z, b * o.bm, 0.08, 0.85);
    }
    const c = Math.floor(30 * o.grow);
    for (let i = 0; i < c; i++) {
      const f = FIB[(i * 47) % 1400]!;
      const [x, y, z] = spinXY(f[0] * 0.22, f[1] * 0.22, f[2] * 0.22, -ry * 3, rx);
      this.dot3(0, 0, R, x, y, z, 1, 0.04, 0.3);
    }
    this.circle3(0, 0, R, 1.3, o.grow, 1.2 + 0.2 * Math.sin(o.T * 0.0004), o.T * 0.0011 * (1 + 2 * o.gS), 0.3, 0.7 * o.bm, 0.3, 0.7);
    this.circle3(0, 0, R, 1.5, o.grow, 0.5, -o.T * 0.0007 * (1 + 2 * o.gS), -0.5, 0.55 * o.bm, 0.3, 0.7, 5.5);
  }

  private orbCore(R: number, o: OrbState): void {
    for (let i = 0; i < 4; i++) {
      const lit = i === 0 ? 1 : Math.max(0.12, Math.min(1, o.abs - (i - 1)));
      const r = 0.3 + i * 0.24;
      const w = (i % 2 ? -1 : 1) * (0.0009 - i * 0.00012) * (1 + o.gS);
      const wave = o.gS * bump(this.sincePulse() - i * 90, 120, 260);
      const rr = r + 0.05 * wave;
      const b = (0.45 + 0.55 * lit + 0.4 * wave) * o.bm * (i === 0 ? 1 : lit);
      this.circle3(0, 0, R, rr, o.grow, o.T * w, o.T * w * 1.3, 0.2 * i, b, 0.06 + 0.1 * i, 0.55, 4.5);
      this.circle3(0, 0, R, rr, o.grow, o.T * w * 0.7 + 1.57, -o.T * w, 0.5 + 0.3 * i, b, 0.06 + 0.1 * i, 0.55, 4.5);
    }
    this.dot(0, 0, 1, 0.04);
  }
  private sincePulse(): number {
    return this.T - this.lastTextAt;
  }

  // Unit vector from the orb toward source s's note, tilted toward the viewer.
  private arrival(s: number): [number, number, number] {
    const c = this.docs[s]!;
    const l = Math.hypot(c[0], c[1]) || 1;
    const m = Math.hypot(c[0] / l, c[1] / l, 0.5);
    return [c[0] / l / m, c[1] / l / m, 0.5 / m];
  }

  private lensRings(k: number, pulse: number, rip: number, bm: number, orbR: number): void {
    const T = this.T;
    const g = (i: number) => ease((T - i * 140) / 700);
    // Rings keep clear of the orb and of each other when the canvas is small.
    const r2 = Math.max(62 * k + 7 * pulse, orbR * 1.3 + 6);
    const r1 = Math.max(92 * k + 3 * pulse + 3 * rip, r2 + 11);
    const r0 = Math.max(118 * k + 5 * rip, r1 + 11);
    this.ring(0, 0, r0, 7, T * 0.00018, g(0), 0.4 * bm, 0.08);
    this.ring(0, 0, r1, 5.5, -T * 0.00035, g(1), (0.6 + 0.2 * pulse) * bm, 0.08);
    this.ring(0, 0, r2, 4.5, T * 0.0006, g(2), (0.85 + 0.15 * pulse) * bm, 0.06);
    const r = r0 + 9;
    for (let i = 0; i < 24; i++) {
      const a = T * 0.00018 + (i / 24) * TWO_PI;
      const major = i % 6 === 0;
      for (let j = 0; j < (major ? 2 : 1); j++) {
        const rr = r + j * 5;
        this.dot(Math.cos(a) * rr, Math.sin(a) * rr, (major ? 0.7 : 0.4) * bm * g(0), 0.08);
      }
    }
  }

  /** Fills `out` (N * 4 floats) for the current clock; the layout must be set first. */
  write(out: Float32Array = this.pos): Float32Array {
    const real = this.pos;
    this.pos = out;
    const T = this.T;
    const { N, nLead, P, Pn } = this;
    const sf = ease((T - this.doneAt) / 700);
    const gS = ease((T - this.textAt) / 300) * (1 - ease((T - this.doneAt) / 700));
    const lastSrc = this.sources.length ? this.sources[this.sources.length - 1]!.at : -Infinity;
    const fade0 = this.textAt === Infinity ? Infinity : Math.max(this.textAt + 300, lastSrc + 800);
    const nf = 1 - ease((T - fade0) / 600);
    this.gain = 1 - ease((T - this.exitAt) / 450);
    const lensK = 0.8 * this.ks;

    let absorbed = 0;
    let pulse = 0;
    let rip = 0;
    for (const s of this.sources) {
      absorbed += ease((T - s.at - 400) / 900);
      pulse = Math.max(pulse, bump(T - s.at - 450, 250, 500));
      const e = (T - s.at - 450) / 900;
      if (e > 0 && e < 1) rip = Math.max(rip, 1 - e);
    }
    const kick = gS > 0 ? Math.max(0, 1 - (T - this.lastTextAt) / DELTA) : 0;
    const breath = gS * kick;
    const g0 = ease(T / 600);

    this.begin(this.dustStart, N - this.dustStart);
    for (let k = 0; k < 1600; k++)
      this.dot((hash(k, 11) - 0.5) * this.W, (hash(k, 12) - 0.5) * this.H, (0.12 + 0.1 * hash(k, 13)) * ease(T / 600) * (1 - 0.3 * sf), 0.6);
    this.finish();
    this.notes(nf);

    const orbR = (this.orbBase() + Math.max(1, this.ks) * (9 * ease(absorbed / Math.max(3, this.sources.length)) + 2.5 * breath + 3 * pulse)) * (1 - 0.1 * sf);
    this.begin(0, nLead);
    this.lensRings(lensK, pulse + 0.4 * breath, rip, (1 - 0.25 * sf) * (1 + 0.1 * breath), this.orbBase());
    const o: OrbState = { T, abs: absorbed, pulse, gS, grow: g0, bm: 1 - 0.25 * sf + 0.15 * pulse };
    if (this.orb === 0) this.orbGlobe(orbR, o);
    else this.orbCore(orbR, o);
    this.finish();

    for (let s = 0; s < CAP; s++) {
      this.begin(nLead + s * Pn, Pn);
      const src = this.sources[s];
      if (src) {
        const c = this.docs[s]!;
        const dl = Math.hypot(c[0], c[1]) || 1;
        const [ax, ay] = this.anchor(s, 0, 0);
        const er = orbR * 1.05;
        const hi = ease((T - src.at) / 650);
        const out2 = 1 - ease((T - src.at - 550) / 600);
        // The rope fades in place rather than retracting, so it always starts on the note's text.
        if (hi > 0.001 && out2 > 0.001)
          this.rope(ax, ay, (c[0] / dl) * er, (c[1] / dl) * er, hi, { braid: 3.2, b: 0.95 * out2, h0: 0.3, h1: 0.08, speed: 0.22, chunk: 3 });
      }
      this.finish();
    }

    this.begin(nLead + 3 * P, P);
    if (gS > 0.001) {
      const { from, to } = this.answerRope();
      this.rope(from[0], from[1], to[0], to[1], gS, { braid: 3.2, b: 0.9, h0: 0.08, h1: 0.7, speed: 0.16, chunk: 4 });
    }
    this.finish();
    this.pos = real;
    return out;
  }
}

export const THINKING_PAIRS = ["#ff7a59", "#8a6bff"] as const;
const POSTER_PX = 50;

// Only the registry's poster: the live scene is driven by chat events, not by a story beat.
export const thinking: FormationDef = {
  view: { w: 8, h: 6, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  build(n, ctx) {
    const s = new ThinkingScene(n, ctx.seed ?? 7);
    s.layout(8 * POSTER_PX, 6 * POSTER_PX, 1);
    for (const id of ["roles", "platform", "agents"]) s.push({ type: "source", doc_id: id, title: id });
    s.step(2400);
    const f: Formation = { pos: new Float32Array(n * 4), aux: new Float32Array(n * 4) };
    s.write(f.pos);
    for (let i = 0; i < n; i++) {
      f.pos[i * 4] = f.pos[i * 4]! / POSTER_PX;
      f.pos[i * 4 + 1] = f.pos[i * 4 + 1]! / POSTER_PX;
    }
    return f;
  },
};

export const formations = { thinking };
