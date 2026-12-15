// Dev/test entry: hooks inert unless a spec sets window.__e2e before load or passes ?seed=.
// Boot imports readyMs from here; never re-export through index.
declare global {
  interface Window {
    __e2e?: { readyMs?: number; frames?: number };
  }
}

/** Boot watchdog length; e2e can lengthen it under load. */
export function readyMs(fallback: number): number {
  return (typeof window !== "undefined" && window.__e2e?.readyMs) || fallback;
}

/** Counts director frames so specs wait on sim progress, not wall time. */
export function countFrame(): void {
  const e = window.__e2e;
  if (e) e.frames = (e.frames ?? 0) + 1;
}

/** mulberry32 from `?seed=`; Math.random when absent. */
export function seededRandom(seed: string | null): () => number {
  if (seed === null || seed === "") return Math.random;
  let a = [...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
