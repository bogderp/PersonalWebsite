import type Lenis from "lenis";
import type { VirtualScrollData } from "lenis";

/** Scroll positions the pager stops at: each beat top, extra steps inside a beat taller than the view, and the page end. */
export function pagerStops(beats: { top: number; height: number }[], vh: number, max: number): number[] {
  const out: number[] = [];
  for (const b of beats) {
    out.push(b.top);
    for (let y = b.top + vh * 0.85; y < b.top + b.height - vh + 1; y += vh * 0.85) out.push(Math.min(y, b.top + b.height - vh));
  }
  out.push(max);
  return [...new Set(out.map((y) => Math.round(Math.min(Math.max(0, y), max))))].sort((a, b) => a - b);
}

/** Index of the stop at or just past `y` in direction `dir`, given the stop nearest `y` is `at`. */
export function nextStop(stops: number[], y: number, dir: 1 | -1): number {
  if (dir > 0) {
    const i = stops.findIndex((s) => s > y + 2);
    return i < 0 ? stops.length - 1 : i;
  }
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i]! < y - 2) return i;
  return 0;
}

const SKIP = "textarea, input, select, dialog, [data-lenis-prevent], #story-sheet";
const GAP_MS = 120; // a wheel pause this long ends a gesture, so trackpad inertia can't page twice
const SWIPE_PX = 30;

/** Splits a wheel stream into gestures. Mid-swipe the deltas wobble, so only a rise out of a deep lull (under 40% of the peak) is a new swipe. */
export function createGestureTracker() {
  let last = -Infinity;
  let lastMag = 0;
  let rises = 0;
  let peak = 0;
  let trough = Infinity;
  return (now: number, mag: number): boolean => {
    rises = mag > lastMag ? rises + 1 : 0;
    if (mag >= peak) {
      peak = mag;
      trough = Infinity;
    } else trough = Math.min(trough, mag);
    const lull = trough < peak * 0.4;
    const fresh = now - last > GAP_MS || (lull && rises >= 2 && mag > trough * 1.6 + 4);
    last = now;
    lastMag = mag;
    if (fresh) {
      rises = 0;
      peak = mag;
      trough = Infinity;
    }
    return fresh && mag > 1;
  };
}

/** Every wheel gesture, swipe or paging key moves exactly one stop; the reader never rests between beats. */
export function createPager(lenis: Lenis, getStops: () => number[], signal: AbortSignal) {
  let busy = false;
  let queued: 1 | -1 | 0 = 0;
  const isFresh = createGestureTracker();
  let touchY: number | null = null;

  const go = (dir: 1 | -1) => {
    const stops = getStops();
    const y = stops[nextStop(stops, lenis.targetScroll, dir)]!;
    if (Math.abs(y - lenis.targetScroll) < 2) return;
    busy = true;
    lenis.scrollTo(y, {
      duration: Math.min(0.95, 0.5 + Math.abs(y - lenis.scroll) / 4000),
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
      lock: true,
      force: true,
      onComplete: () => {
        busy = false;
        const d = queued;
        queued = 0;
        if (d) go(d);
      },
    });
  };
  // A swipe made while a page is still moving runs once it lands, instead of being dropped.
  const request = (dir: 1 | -1) => (busy ? (queued = dir) : go(dir));
  const skip = (t: EventTarget | null) => t instanceof Element && !!t.closest(SKIP);

  const virtualScroll = ({ deltaX, deltaY, event }: VirtualScrollData): boolean => {
    if (event.ctrlKey || skip(event.target) || Math.abs(deltaX) > Math.abs(deltaY)) return true;
    if (event.cancelable) event.preventDefault();
    if (event.type !== "wheel") return false;
    if (isFresh(performance.now(), Math.abs(deltaY))) request(deltaY > 0 ? 1 : -1);
    return false;
  };

  const opts = { passive: true, signal };
  addEventListener("touchstart", (e) => (touchY = skip(e.target) ? null : e.touches[0]!.clientY), opts);
  addEventListener(
    "touchend",
    (e) => {
      if (touchY === null) return;
      const dy = touchY - e.changedTouches[0]!.clientY;
      touchY = null;
      if (Math.abs(dy) > SWIPE_PX) request(dy > 0 ? 1 : -1);
    },
    opts,
  );
  addEventListener(
    "keydown",
    (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || skip(e.target) || (e.key === " " && (e.target as Element).closest?.("button, a"))) return;
      const down = ["ArrowDown", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey);
      const up = ["ArrowUp", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey);
      if (!down && !up) return;
      e.preventDefault();
      request(down ? 1 : -1);
    },
    { signal },
  );
  return { virtualScroll };
}
