import { slowWindow } from "./slow-window";

// Particle count first, resolution last: a 2x display stays at dpr >= 1.5 until the floor.
export const LEVELS: { dpr: number; frac: number }[] = [
  { dpr: 3, frac: 1 },
  { dpr: 2, frac: 0.8 },
  { dpr: 2, frac: 0.6 },
  { dpr: 1.5, frac: 0.5 },
  { dpr: 1, frac: 0.4 },
];
const FLOOR = LEVELS.length - 1;

export const SIZES = [192, 320, 512, 1024] as const;
export type Size = (typeof SIZES)[number];
const isSize = (v: unknown): v is Size => SIZES.includes(v as Size);
export const sizeUp = (s: Size): Size => SIZES[Math.min(SIZES.indexOf(s) + 1, SIZES.length - 1)]!;
export const sizeDown = (s: Size): Size => SIZES[Math.max(SIZES.indexOf(s) - 1, 0)]!;
/** A grown allocation starts here and climbs, so the bigger grid shows less until it is proven. */
export const GROW_LEVEL = 2;

export interface Learned {
  size: Size;
  level: number;
  /** Largest size this device may grow to; lowered when a size proved too slow even at the floor. */
  cap: Size;
}

export interface Quality {
  size: Size;
  level: number;
  maxDpr: number;
  /** Best level the ladder may climb to; the start level itself when the device is held at its floor. */
  top: number;
  maxSize: Size;
  /** False when pinned or held at the floor: the session neither reads nor writes memory. */
  remember: boolean;
}

/** 512 holds every fly-by landmark in full detail at once; only roomy desktops guess it. 1024 is never guessed. */
export function startQuality(o: {
  software: boolean;
  saveData: boolean;
  cores: number;
  small: boolean;
  coarse: boolean;
  memory?: number | undefined;
  renderer?: string | undefined;
  pin?: Size | undefined;
  learned?: Learned | null | undefined;
}): Quality {
  if (o.software || o.saveData || o.cores <= 2)
    return { size: o.pin ?? 192, level: FLOOR, maxDpr: 1, top: FLOOR, maxSize: o.pin ?? 192, remember: false };
  // Phones cap at 512: a 1024 grid's formation buffers risk the tab's memory budget.
  const phone = o.small || o.coarse;
  const maxDpr = phone ? 3 : 2;
  const maxSize: Size = phone ? 512 : 1024;
  if (o.pin) return { size: o.pin, level: 0, maxDpr, top: 0, maxSize: o.pin, remember: false };
  const l = o.learned;
  if (l) {
    const size = l.size > maxSize ? maxSize : l.size;
    const cap = l.cap > maxSize ? maxSize : l.cap;
    return { size, level: l.level, maxDpr, top: 0, maxSize: cap, remember: true };
  }
  // Phones start at full detail; the ladder steps down if one can't keep up.
  if (phone) return { size: 320, level: 0, maxDpr, top: 0, maxSize, remember: true };
  const roomy = o.cores >= 8 && (o.memory ?? 8) >= 8 && !/intel.*\b(u?hd)\b/i.test(o.renderer ?? "");
  return { size: roomy ? 512 : 320, level: 0, maxDpr, top: 0, maxSize, remember: true };
}

export function nextLevel(level: number, frameMs: number[], refreshMs: number): number {
  if (!slowWindow(frameMs, slowMs(refreshMs))) return level;
  return Math.min(level + 1, FLOOR);
}
const slowMs = (refreshMs: number) => Math.max(1.3 * refreshMs, 8.3);

/** Up needs this much fresh frame time, against the 1 s that can take a level down. */
export const FAST_MS = 3000;

/** At most 10% of the last FAST_MS of frames missed the refresh by a quarter; a gap below 1.3x is the hysteresis band. */
export function fastWindow(frameMs: number[], refreshMs: number): boolean {
  let span = 0;
  let n = 0;
  let late = 0;
  for (let i = frameMs.length - 1; i >= 0 && span < FAST_MS; i--) {
    const ms = frameMs[i]!;
    span += ms;
    n++;
    if (ms > 1.25 * refreshMs) late++;
  }
  return span >= FAST_MS && late <= 0.1 * n;
}

/** GPU ms per frame under half the refresh is headroom; null when too few valid samples to say (no timer, disjoint). */
export function gpuHeadroom(gpuMs: number[], refreshMs: number): boolean | null {
  const ok = gpuMs.filter((v) => Number.isFinite(v) && v > 0 && v < 250);
  if (ok.length < 30) return null;
  ok.sort((a, b) => a - b);
  return ok[ok.length >> 1]! < 0.5 * refreshMs;
}

/** Fast ladder checks (about 500 ms apart) before a failed probe's ceiling is lifted. */
const RETRY_STEPS = 60;

export type Step = "up" | "down" | "grow" | "shrink" | null;

/**
 * Hysteresis ladder: down on today's 1 s slow window, up after FAST_MS of fast frames with GPU
 * headroom (or, without a timer, as a probe). A level that was stepped up to and then proved slow
 * becomes the session's ceiling, so the ladder cannot oscillate. `grow` and `shrink` fire once
 * each and only ask for a different allocation on the next load.
 */
export class Ladder {
  /** Best level still allowed this session. */
  ceil: number;
  private probe = -1;
  private calm = 0;
  private grew = false;
  private shrank = false;

  constructor(
    public level: number,
    top = 0,
  ) {
    this.ceil = Math.min(top, level);
  }

  step(frameMs: number[], gpuMs: number[], refreshMs: number): Step {
    if (slowWindow(frameMs, slowMs(refreshMs))) {
      this.calm = 0;
      if (this.level >= FLOOR) {
        if (this.shrank) return null;
        this.shrank = true;
        return "shrink";
      }
      if (this.probe === this.level) this.ceil = this.level + 1;
      this.probe = -1;
      this.level++;
      return "down";
    }
    if (!fastWindow(frameMs, refreshMs) || gpuHeadroom(gpuMs, refreshMs) === false) return null;
    // A ceiling set in a busy moment is lifted one level after a long fast stretch.
    if (this.level === this.ceil && this.ceil > 0 && ++this.calm >= RETRY_STEPS) {
      this.calm = 0;
      this.ceil--;
    }
    if (this.level > this.ceil) {
      this.probe = --this.level;
      return "up";
    }
    if (this.level === 0 && !this.grew) {
      this.grew = true;
      return "grow";
    }
    return null;
  }
}

const KEY = "particles.quality.v2";
// A worse allocation is kept only when a second page load asks for it, so one busy moment never sticks.
let SESSION = Math.random().toString(36).slice(2);
/** Test seam: the next call acts as a fresh page load. */
export const newSession = () => (SESSION = Math.random().toString(36).slice(2));
type Store = Pick<Storage, "getItem" | "setItem">;

function parse(store: Pick<Storage, "getItem"> | undefined, renderer: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    return v && v.renderer === renderer ? v : null;
  } catch {
    return null;
  }
}

function toLearned(v: Record<string, unknown> | null): Learned | null {
  if (!v || !isSize(v.size) || !isSize(v.cap) || v.size > v.cap) return null;
  const level = v.level;
  if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > FLOOR) return null;
  return { size: v.size, level, cap: v.cap };
}

/** The settled allocation for this device and renderer; anything unreadable or stale reads as none. */
export function loadLearned(store: Pick<Storage, "getItem"> | undefined, renderer: string): Learned | null {
  return toLearned(parse(store, renderer));
}

export function saveLearned(store: Store | undefined, renderer: string, l: Learned): void {
  try {
    const prev = parse(store, renderer);
    const old = toLearned(prev);
    const worse = old ? l.size < old.size || l.cap < old.cap || (l.size === old.size && l.level > old.level) : l.level > 0;
    const dip = prev?.dip as { s?: string; n?: number } | undefined;
    const n = !dip ? 1 : dip.s === SESSION ? (dip.n ?? 1) : (dip.n ?? 1) + 1;
    const confirmed = !worse || prev?.c === SESSION || n >= 2;
    const mark = worse || prev?.c === SESSION ? { c: SESSION } : {};
    store?.setItem(KEY, JSON.stringify(confirmed ? { ...l, renderer, ...mark } : { ...old, renderer, dip: { s: SESSION, n } }));
  } catch {
    // Private mode or a full quota: the next visit guesses again.
  }
}

/** The session's memory writer: a no-op when pinned or held at the floor, so those never teach the next visit. */
export function learnedWriter(q: Quality, store: Store | undefined, renderer: string): (l: Learned) => void {
  return q.remember ? (l) => saveLearned(store, renderer, l) : () => {};
}
