import { loadChunk } from "../lib/chunk";
import { loadDirector } from "../particles/loaders";
import type { StoryApi, StoryOptions } from "../particles/types";
import { warmGl } from "../particles/warm-gl";

// Lazy so the first load stays small; only the ask beat needs it.
const apiStatus = () => loadChunk(() => import("../lib/api")).then((m) => m.getStatus());

export function whenIdle(
  win: {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown;
    setTimeout: (cb: () => void, ms: number) => unknown;
  },
  fn: () => void,
): void {
  if (win.requestIdleCallback) win.requestIdleCallback(fn, { timeout: 2000 });
  else win.setTimeout(fn, 200);
}

// Idle can fire before a starved compositor presents the first paint; wait for it, capped.
function afterFirstPaint(f: () => void): void {
  if (performance.getEntriesByName("first-contentful-paint").length) return f();
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    f();
  };
  try {
    new PerformanceObserver((_, o) => (o.disconnect(), go())).observe({ type: "paint", buffered: true });
  } catch {
    return go();
  }
  // Where paint timing exists FCP will come, just late on a starved CI runner; the cap only covers browsers without it.
  setTimeout(go, PerformanceObserver.supportedEntryTypes?.includes("paint") ? 5000 : 1000);
}

// A rejected import is dropped so a later start can retry it.
export function memoLoader<K extends string, V>(fns: Record<K, () => Promise<V>>): (k: K) => Promise<V> {
  const loading = new Map<K, Promise<V>>();
  return (k) => {
    const hit = loading.get(k);
    if (hit) return hit;
    const p = fns[k]();
    loading.set(k, p);
    p.catch(() => loading.delete(k));
    return p;
  };
}

export interface StoryEnv {
  root: { dataset: Record<string, string | undefined> };
  reducedMotion: { matches: boolean; addEventListener(type: "change", f: () => void): void };
  hasWebGL2: boolean;
  whenIdle(f: () => void): void;
  warm(): Promise<void>;
  load(): Promise<{ startStory(o: StoryOptions): Promise<StoryApi> }>;
  setTimeout(f: () => void, ms: number): unknown;
  clearTimeout(t: unknown): void;
  onReady(f: () => void): void;
  closeSheetOnLink(): void;
}

const READY_MS = 8000;

// The sheet is a popover, so a tapped link would leave it covering the page it jumped to.
function closeSheetOnLink(): void {
  document.addEventListener("click", (e) => {
    if (!(e.target as Element | null)?.closest("#story-sheet a")) return;
    const sheet = document.getElementById("story-sheet");
    if (sheet?.matches(":popover-open")) sheet.hidePopover();
  });
}

function browserEnv(): StoryEnv {
  return {
    root: document.documentElement,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)"),
    hasWebGL2: "WebGL2RenderingContext" in window,
    whenIdle: (f) => whenIdle(window, () => afterFirstPaint(f)),
    warm: warmGl,
    load: () => loadChunk(loadDirector),
    setTimeout: (f, ms) => window.setTimeout(f, ms),
    clearTimeout: (t) => window.clearTimeout(t as number),
    onReady: (f) => window.addEventListener("particles:ready", f, { once: true }),
    closeSheetOnLink,
  };
}

/** Starts the particle story after first paint; every failure leaves the posters showing (`data-gl="off"`). */
export function bootStory(env: StoryEnv = browserEnv()): void {
  const { dataset } = env.root;
  env.closeSheetOnLink();
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (!env.hasWebGL2) {
      dataset.gl = "off";
      return;
    }
    dataset.gl = "pending";
    const stop = new AbortController();
    const fail = () => {
      stop.abort();
      dataset.gl = "off";
    };
    const timer = env.setTimeout(fail, READY_MS);
    env.onReady(() => env.clearTimeout(timer));
    env
      .warm()
      .then(() => env.load())
      .then((m) => m.startStory({ signal: stop.signal, status: apiStatus }))
      .catch(fail);
  };
  if (env.reducedMotion.matches) {
    delete dataset.gl;
    env.reducedMotion.addEventListener("change", () => {
      if (!env.reducedMotion.matches) env.whenIdle(start);
    });
  } else env.whenIdle(start);
}
