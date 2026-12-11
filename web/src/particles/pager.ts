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
const GAP_MS = 140; // a wheel pause this long ends a gesture
const LOCK_MS = 450; // after a page, wobble and inertia from the same swipe can't count again
const SWIPE_PX = 30;

/**
 * Splits a wheel stream into gestures, so a light flick and a long hard swipe both count once.
 * A new gesture is a pause, or (as in Lethargy.js) the recent deltas running well above the ones
 * just before: inertia only decays, so that means a finger is pushing again.
 */
export function createGestureTracker() {
  let last = -Infinity;
  let fired = -Infinity;
  const hist: number[] = [];
  return (now: number, mag: number): boolean => {
    const gap = now - last > GAP_MS;
    last = now;
    if (gap) hist.length = 0;
    hist.push(mag);
    if (hist.length > 8) hist.shift();
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const pushing = hist.length === 8 && mean(hist.slice(4)) > mean(hist.slice(0, 4)) * 1.5 + 2;
    const fresh = mag > 0.5 && (gap || (pushing && now - fired > LOCK_MS));
    if (fresh) {
      fired = now;
      hist.length = 0;
      hist.push(mag);
    }
    return fresh;
  };
}

/** Every wheel gesture, swipe or paging key moves exactly one stop; input during a move is dropped, never queued. */
export function createPager(lenis: Lenis, getStops: () => number[], signal: AbortSignal) {
  let busy = false;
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
      onComplete: () => (busy = false),
    });
  };
  const request = (dir: 1 | -1) => {
    if (!busy) go(dir);
  };
  const skip = (t: EventTarget | null) => t instanceof Element && !!t.closest(SKIP);

  const virtualScroll = ({ deltaX, deltaY, event }: VirtualScrollData): boolean => {
    if (event.ctrlKey || skip(event.target) || Math.abs(deltaX) > Math.abs(deltaY)) return true;
    // Cancelling touchstart/touchend would also cancel a tap's click on buttons and links.
    if (event.type === "touchstart" || event.type === "touchend") return false;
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
