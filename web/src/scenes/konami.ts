// Konami detector plus the persistent unlock. Stays in the main bundle, so it imports nothing heavy.
import { loadChunk } from "../lib/chunk";
import { markFound } from "../lib/eggs";
export type Step = "up" | "down" | "left" | "right" | "b" | "a" | "tap";
export const CODE: readonly Step[] = ["up", "up", "down", "down", "left", "right", "left", "right", "b", "a"];
/** Touch: the eight arrows are swipes, then two taps stand in for B and A. */
export const SWIPE_MIN_PX = 40;

const KEYS: Record<string, Step> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", b: "b", B: "b", a: "a", A: "a" };
export const stepForKey = (key: string): Step | null => KEYS[key] ?? null;

export function swipeStep(dx: number, dy: number): Step | null {
  if (Math.hypot(dx, dy) < SWIPE_MIN_PX) return null;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

const matches = (want: Step, got: Step) => want === got || (got === "tap" && (want === "b" || want === "a"));

export interface Detector {
  /** Feeds a step; `ok` is true when it advanced the code, `done` when the code completed. */
  feed(s: Step): { ok: boolean; done: boolean; at: number };
  readonly at: number;
  reset(): void;
}

export function createDetector(): Detector {
  let at = 0;
  return {
    feed(s) {
      if (matches(CODE[at]!, s)) at++;
      else at = matches(CODE[0]!, s) ? 1 : 0;
      const done = at === CODE.length;
      const out = { ok: at > 0, done, at };
      if (done) at = 0;
      return out;
    },
    get at() {
      return at;
    },
    reset() {
      at = 0;
    },
  };
}

// ---- unlock flag --------------------------------------------------------------------------
export const UNLOCK_KEY = "site-unlock";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const store = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function isUnlocked(s: Store | null = store()): boolean {
  try {
    return s?.getItem(UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}
export function setUnlocked(on: boolean, s: Store | null = store()): void {
  try {
    if (on) s?.setItem(UNLOCK_KEY, "1");
    else s?.removeItem(UNLOCK_KEY);
  } catch {
    /* private mode or quota: the code still works this session */
  }
}

/** Arrows that extend a code already three steps in are swallowed so the pager does not scroll under it. */
export const SUPPRESS_FROM = 3;
export const suppressArrow = (step: Step, at: number, ok: boolean): boolean =>
  ok && at >= SUPPRESS_FROM && (step === "up" || step === "down" || step === "left" || step === "right");

// ---- wiring -------------------------------------------------------------------------------
const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let wired = false;
export function initKonami(): void {
  if (wired || typeof document === "undefined") return;
  wired = true;
  // The engine stays free of site imports, so it announces eggs and this side records them.
  document.addEventListener("story:egg", (e) => markFound((e as CustomEvent<{ id: string }>).detail.id));
  const det = createDetector();
  let lastAt = 0;
  let startY = 0;
  const feed = (s: Step): boolean => {
    const now = performance.now();
    // A pause this long means the visitor wandered off, not that they are mid-code.
    if (now - lastAt > 12000) det.reset();
    lastAt = now;
    const r = det.feed(s);
    if (r.at === 1) startY = scrollY;
    // Back to the starting beat early, so the controller hint lights on the beat it belongs to.
    if (r.at === SUPPRESS_FROM) void settleAt(startY);
    if (r.ok && !r.done) void loadChunk(() => import("../particles/loaders").then((m) => m.loadHint())).then((h) => h.flash(s, r.at)).catch(() => {});
    if (r.done) void unlock(startY);
    return suppressArrow(s, r.at, r.ok);
  };
  addEventListener("keydown", (e) => {
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = stepForKey(e.key);
    // Capture phase, so the pager (which skips defaultPrevented keys) never sees the swallowed arrows.
    if (s && s !== "tap") {
      if (feed(s)) e.preventDefault();
    }
    else if (e.key.length === 1) det.reset();
  }, true);
  let t0: { x: number; y: number } | null = null;
  addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    t0 = e.touches.length === 1 && t && !typing(e.target) ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    if (!t0 || !t) return;
    const s = swipeStep(t.clientX - t0.x, t.clientY - t0.y);
    t0 = null;
    if (s) feed(s);
    else if (det.at >= 8 && window.__particles?.screen?.()?.id === "games") feed("tap");
  }, { passive: true });
  if (isUnlocked()) {
    markFound("konami");
    void mountCheats();
  }
}

/** Waits out any pager glide the first arrows started, then snaps back to where the code began. */
function settleAt(y: number): Promise<void> {
  return new Promise((done) => {
    let last = scrollY;
    let still = performance.now();
    const t0 = still;
    const poll = (now: number) => {
      if (scrollY !== last) [last, still] = [scrollY, now];
      if (now - still > 150 || now - t0 > 1800) {
        if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: "instant" });
        return done();
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
}

async function unlock(y: number) {
  setUnlocked(true);
  markFound("konami");
  await settleAt(y);
  if (reduced() || !window.__particles?.screen) {
    const m = await loadChunk(() => import("./konami-ui"));
    m.calmMessage(reduced());
  } else {
    const { loadArcade } = await loadChunk(() => import("../particles/loaders"));
    const a = await loadArcade();
    a.startArcade(window.__particles);
  }
  void mountCheats();
}

export async function mountCheats(): Promise<void> {
  if (document.getElementById("cheat-btn")) return;
  const btn = document.createElement("button");
  btn.id = "cheat-btn";
  btn.type = "button";
  btn.className = "cheat-btn";
  btn.setAttribute("aria-label", "Cheat menu");
  btn.setAttribute("aria-haspopup", "dialog");
  btn.textContent = "✦";
  btn.addEventListener("click", () => void loadChunk(() => import("./cheats")).then((m) => m.toggleMenu(btn)));
  document.body.append(btn);
}
