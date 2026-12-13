// Umami events, loaded only when PUBLIC_UMAMI_SRC is set at build (see Base.astro).
// The director/pilot dispatch DOM events; this module never imports them.
interface Umami {
  track(name: string, data?: Record<string, string | number>): void;
}
import { observeBeats } from "./beat-observer";

export interface BeatDetail {
  index: number;
  el: Element;
}

const seen = new Set<string>();
let egg = false;
let envSent = false;

const dnt = () => navigator.doNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";

export function track(name: string, data?: Record<string, string | number>): void {
  const u = (window as { umami?: Umami }).umami;
  if (!u || dnt()) return;
  try {
    u.track(name, data);
  } catch {
    // Analytics must never break the page.
  }
}

/** One event per beat per page view; revisits are not new reach. */
export function onBeat({ index, el }: BeatDetail): void {
  const act = el.closest("section.act")?.id ?? "";
  const id = el.id || act;
  if (seen.has(id)) return;
  seen.add(id);
  track("beat", { act, index, id });
}

export interface EnvPayload {
  gl: "webgl2" | "none";
  motion: "full" | "reduced";
  path: "story" | "fallback";
}

/** The director's `on` already proves WebGL2; otherwise the caller's probe decides. */
export function envPayload(directorOn: boolean, reduced: boolean, probe: () => boolean): EnvPayload {
  const gl = directorOn || probe() ? "webgl2" : "none";
  return { gl, motion: reduced ? "reduced" : "full", path: directorOn ? "story" : "fallback" };
}

export function sendEnv(p: EnvPayload): void {
  if (envSent) return;
  envSent = true;
  track("env", { ...p });
}

const probeGl2 = (): boolean => {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
};

/** Waits for boot to settle `data-gl` (on, off, or absent under reduced motion). */
function whenSettled(root: HTMLElement, reduced: boolean, done: () => void): void {
  const settled = () => root.dataset.gl === "on" || root.dataset.gl === "off" || (reduced && !root.dataset.gl);
  if (settled()) return done();
  const mo = new MutationObserver(() => settled() && finish());
  const t = window.setTimeout(finish, 15000);
  function finish() {
    mo.disconnect();
    clearTimeout(t);
    done();
  }
  mo.observe(root, { attributes: true, attributeFilter: ["data-gl"] });
}

function initStory(): void {
  const beats = [...document.querySelectorAll("article.beat")];
  if (!beats.length) return;
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  whenSettled(root, reduced, () => {
    const p = envPayload(root.dataset.gl === "on", reduced, probeGl2);
    sendEnv(p);
    if (p.path === "fallback") observeBeats(beats, onBeat, () => root.dataset.gl === "on");
  });
}

export function onEgg(): void {
  if (egg) return;
  egg = true;
  track("egg", { id: "pilot" });
}

/** Contact is the header link or any rail/sheet link that lands on the form beat. */
export function isContactLink(a: HTMLAnchorElement): boolean {
  if (a.closest("header") && a.textContent?.trim().toLowerCase() === "contact") return true;
  const hash = a.hash.slice(1);
  if (!hash || !a.closest(".timeline, #story-sheet")) return false;
  return !!document.getElementById(hash)?.querySelector("#say-hello-view");
}

export function initAnalytics(): void {
  document.addEventListener("story:beat", (e) => onBeat((e as CustomEvent<BeatDetail>).detail));
  document.addEventListener("story:egg", onEgg);
  initStory();
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a");
    if (a && isContactLink(a)) track("contact", { from: a.closest(".timeline, #story-sheet") ? "rail" : "nav" });
  });
}

export function resetForTest(): void {
  seen.clear();
  egg = false;
  envSent = false;
}
