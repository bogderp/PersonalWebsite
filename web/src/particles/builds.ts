import type { Formation } from "./types";

export const GPU_SLOTS = 6;

/**
 * GPU formation slots. Only these are LRU (an act can hold more keys than slots); CPU buffers
 * live in `BuildCache`. At most one upload per frame keeps scrolling smooth.
 */
export class GpuSlots {
  readonly keys: (string | null)[] = Array(GPU_SLOTS).fill(null);
  /** Last frame a slot was drawn or uploaded, for LRU. */
  readonly used: number[] = Array(GPU_SLOTS).fill(-1);
  /** Last frame a slot's rotation state was advanced; reset on upload so a new formation carries no delta. */
  readonly seen: number[] = Array(GPU_SLOTS).fill(-10);
  private frame = 0;
  private uploaded = false;

  /** `replaced` is true when `reupload` swaps a rebuilt buffer into the slot already holding `key`. */
  constructor(private upload: (slot: number, f: Formation, key: string, replaced: boolean) => void) {}

  begin(frame: number): void {
    this.frame = frame;
    this.uploaded = false;
  }

  /** Forgets `key` so the next `slotFor` uploads a fresh buffer. */
  release(key: string): void {
    const s = this.keys.indexOf(key);
    if (s >= 0) this.keys[s] = null;
  }

  /** Overwrites the slot already holding `key` with its rebuilt buffer; false if it is not resident or one upload is spent. */
  reupload(key: string, cpu: ReadonlyMap<string, Formation>): boolean {
    const at = this.keys.indexOf(key);
    const f = cpu.get(key);
    if (at < 0 || !f || this.uploaded) return false;
    this.upload(at, f, key, true);
    this.uploaded = true;
    this.seen[at] = -10;
    return true;
  }

  /** Slot holding `key`, uploading it if its CPU buffer is ready; -1 if not resident yet. Never evicts a key in `keep`. */
  slotFor(key: string, cpu: ReadonlyMap<string, Formation>, keep: readonly (string | null)[]): number {
    const at = this.keys.indexOf(key);
    if (at >= 0) {
      this.used[at] = this.frame;
      return at;
    }
    const f = cpu.get(key);
    if (!f || this.uploaded) return -1;
    let pick = -1;
    for (let s = 0; s < GPU_SLOTS; s++) {
      if (this.keys[s] === null) {
        pick = s;
        break;
      }
      if (keep.includes(this.keys[s]!)) continue;
      if (pick < 0 || this.used[s]! < this.used[pick]!) pick = s;
    }
    if (pick < 0) return -1;
    this.upload(pick, f, key, false);
    this.uploaded = true;
    this.keys[pick] = key;
    this.used[pick] = this.frame;
    this.seen[pick] = -10;
    return pick;
  }
}

/** 255 per dot whose target (pos or aux) differs between two buffers of one formation, else 0. */
export function changedDots(a: Formation, b: Formation): Uint8Array {
  const n = b.pos.length / 4;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    for (let c = 0; c < 4; c++) {
      if (a.pos[o + c] !== b.pos[o + c] || a.aux[o + c] !== b.aux[o + c]) {
        out[i] = 255;
        break;
      }
    }
  }
  return out;
}

/** CPU formation buffers: built once per key, kept only for keys the current plan wants. */
export class BuildCache {
  readonly cpu = new Map<string, Formation>();
  private inflight = new Set<string>();
  private wanted: string[] = [];
  // Background prebuilds: kept across plans, built after the plan's own keys.
  private extra: string[] = [];
  // The key a clicked jump needs: built before everything else, kept afterwards.
  private urgent: string | null = null;
  private stopped = false;
  // Keys being rebuilt while their old buffer stays served; `redo` marks a refresh that landed mid-build.
  private stale = new Set<string>();
  private redo = new Set<string>();
  /** Prebuilds in flight at once; the plan's own builds keep `max`. */
  preLimit = 1;

  constructor(
    private build: (key: string) => Promise<Formation>,
    private fallback: () => Formation,
    private max = 3,
  ) {}

  /** Keys in priority order; anything cached but not listed is dropped. */
  plan(keys: string[]): void {
    this.wanted = keys;
    const keep = new Set([...keys, ...this.extra, ...(this.urgent ? [this.urgent] : [])]);
    for (const k of this.cpu.keys()) if (!keep.has(k)) this.cpu.delete(k);
    this.pump();
  }

  /** Adds one key to the prebuilt set; resolves when it is cached (or dropped by a failed build). */
  prebuild(key: string): Promise<void> {
    if (!this.extra.includes(key)) this.extra.push(key);
    this.plan(this.wanted);
    return new Promise((done) => {
      const poll = () => (this.cpu.has(key) || this.stopped ? done() : setTimeout(poll, 50));
      poll();
    });
  }

  /** Builds `key` ahead of the plan and the prebuilds. */
  prioritize(key: string): void {
    if (this.cpu.has(key)) return;
    this.urgent = key;
    if (!this.extra.includes(key)) this.extra.push(key);
    this.plan(this.wanted);
  }

  isBuilding(key: string): boolean {
    return this.inflight.has(key);
  }

  /** Drops a cached buffer so `plan` rebuilds it. */
  invalidate(key: string): void {
    this.cpu.delete(key);
  }

  /** Rebuilds `key` keeping the old buffer cached until the new one lands; refreshes during a build coalesce. */
  refresh(key: string): void {
    this.stale.add(key);
    if (this.inflight.has(key)) this.redo.add(key);
    this.pump();
  }

  isStale(key: string): boolean {
    return this.stale.has(key);
  }

  stop(): void {
    this.stopped = true;
  }

  private pump(): void {
    if (this.stopped) return;
    const order = [...(this.urgent ? [this.urgent] : []), ...this.wanted, ...this.extra];
    for (const key of order) {
      // Prebuilds take one slot, so a click never queues behind two of them.
      const pre = key !== this.urgent && !this.wanted.includes(key);
      if (this.inflight.size >= (pre ? this.preLimit : this.max)) continue;
      if ((this.cpu.has(key) && !this.stale.has(key)) || this.inflight.has(key)) continue;
      this.inflight.add(key);
      this.build(key)
        .catch(() => this.fallback())
        .then((f) => {
          this.inflight.delete(key);
          if (this.urgent === key) this.urgent = null;
          // A refresh landed mid-build: this result is out of date, build again.
          if (this.redo.delete(key)) return this.pump();
          this.stale.delete(key);
          if (this.wanted.includes(key) || this.extra.includes(key)) this.cpu.set(key, f);
          this.pump();
        });
    }
  }
}
