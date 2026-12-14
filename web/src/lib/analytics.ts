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

const seen = new Set<number>();
let egg = false;
let fallbackSent = false;
let ended = false;
let dragged = false;
let firstScreen = true;
let screenNow = 0;

const dnt = () => navigator.doNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";

export function track(name: string, data?: Record<string, string | number>): void {
  const u = (window as { umami?: Umami }).umami;
  if (!u || dnt()) return;
  try {
    u.track(name.slice(0, 50), data);
  } catch {
    // Analytics must never break the page.
  }
}

// Umami caps event names at 50 characters.
export function screenName(n: number, label: string): string {
  const l = label.trim();
  if (!l) return `Screen ${String(n).padStart(2, "0")}`;
  const prefix = `Screen ${String(n).padStart(2, "0")} · `;
  const room = 50 - prefix.length;
  return prefix + (l.length > room ? `${l.slice(0, room - 1).trimEnd()}…` : l);
}

/** A grouped (two-up) screen is wrapped, so its data-screen lives on the first cell. */
function screenEl(el: Element): HTMLElement {
  const e = el as HTMLElement;
  return e.dataset?.screen ? e : (e.querySelector?.<HTMLElement>("[data-screen]") ?? e);
}

/** Label comes from the timeline tick for the screen, the same text the rail shows. */
function labelOf(n: number, src: Element): string {
  const tick = typeof document === "undefined" ? null : document.querySelector(`nav.timeline .ticks a[data-screen="${n}"]`);
  return tick?.textContent?.trim() || src.querySelector?.("h2")?.textContent?.trim() || "";
}

/** One event per screen per page view; revisits are not new reach. */
export function onBeat({ index, el }: BeatDetail, path: EnvPayload["path"] = "story"): void {
  const src = screenEl(el);
  const n = Number(src.dataset?.screen) || index + 1;
  if (seen.has(n)) return;
  seen.add(n);
  screenNow = n;
  const act = el.closest("section.act")?.id ?? src.closest?.("section.act")?.id ?? "";
  const id = src.id || act;
  const data: Record<string, string | number> = { act, index, id, screen: n };
  if (firstScreen) {
    firstScreen = false;
    Object.assign(data, currentEnv(path));
  }
  track(screenName(n, labelOf(n, src)), data);
  if (!ended && src.querySelector?.(".say-hello")) {
    ended = true;
    track("Reached the end", { screen: n });
  }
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

/** Normal visits send nothing; only the no-3D paths are worth an event. */
export function sendFallback(p: EnvPayload): void {
  if (fallbackSent || p.path !== "fallback") return;
  fallbackSent = true;
  track(p.motion === "reduced" ? "Reduced motion (no 3D)" : "No 3D (fallback)", { gl: p.gl, motion: p.motion });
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

// The director fires story:beat before data-gl flips to "on", so the event's origin decides the path.
function currentEnv(path: EnvPayload["path"]): EnvPayload {
  return envPayload(path === "story", matchMedia("(prefers-reduced-motion: reduce)").matches, probeGl2);
}

function initStory(): void {
  const beats = [...document.querySelectorAll("article.beat")];
  if (!beats.length) return;
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  whenSettled(root, reduced, () => {
    const p = envPayload(root.dataset.gl === "on", reduced, probeGl2);
    sendFallback(p);
    if (p.path === "fallback") observeBeats(beats, (b) => onBeat(b, "fallback"),() => root.dataset.gl === "on");
  });
}

export function onEgg(): void {
  if (egg) return;
  egg = true;
  track("Found the helicopter", { id: "pilot", screen: screenNow });
}

export function onDrag(): void {
  if (dragged) return;
  dragged = true;
  track("Dragged the 3D model", { screen: screenNow });
}

/** Contact is the header link or any rail/sheet link that lands on the form beat. */
export function isContactLink(a: HTMLAnchorElement): boolean {
  if (a.closest("header") && a.textContent?.trim().toLowerCase() === "contact") return true;
  const hash = a.hash.slice(1);
  if (!hash || !a.closest(".timeline, #story-sheet")) return false;
  return !!document.getElementById(hash)?.querySelector("#say-hello-view");
}

export function outboundName(href: string, here: string): string | null {
  try {
    const u = new URL(href, `https://${here}`);
    if (!/^https?:$/.test(u.protocol) || u.host === here) return null;
    return `Outbound · ${u.hostname.replace(/^www\./, "")}`.slice(0, 50);
  } catch {
    return null;
  }
}

const MILESTONES: [number, string][] = [
  [60, "Stayed 1 min"],
  [180, "Stayed 3 min"],
];

/** Counts only seconds the tab is visible; fires each milestone once. */
export function startDwell(): void {
  let secs = 0;
  const t = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    secs++;
    for (const [at, name] of MILESTONES) if (secs === at) track(name, { seconds: at });
    if (secs >= MILESTONES[MILESTONES.length - 1]![0]) clearInterval(t);
  }, 1000);
}

/** The recorder ignores Do Not Track itself, so it is only injected when the visitor allows it. */
function loadRecorder(): void {
  const tag = document.querySelector<HTMLScriptElement>("script[data-recorder]");
  if (!tag || dnt()) return;
  const s = document.createElement("script");
  s.src = tag.dataset.recorder!;
  s.dataset.websiteId = tag.dataset.websiteId!;
  s.dataset.hostUrl = tag.dataset.hostUrl ?? "/";
  document.head.append(s);
}

export function initAnalytics(): void {
  document.addEventListener("story:beat", (e) => onBeat((e as CustomEvent<BeatDetail>).detail));
  document.addEventListener("story:egg", onEgg);
  document.addEventListener("story:drag", onDrag);
  initStory();
  startDwell();
  loadRecorder();
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a");
    if (!a) return;
    if (isContactLink(a)) track(`Contact click · ${a.closest(".timeline, #story-sheet") ? "rail" : "header"}`);
    const out = outboundName(a.getAttribute("href") ?? "", location.host);
    if (out) track(out);
  });
}

export function resetForTest(): void {
  seen.clear();
  egg = fallbackSent = ended = dragged = false;
  firstScreen = true;
  screenNow = 0;
}
