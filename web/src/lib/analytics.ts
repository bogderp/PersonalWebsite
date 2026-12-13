// Umami events, loaded only when PUBLIC_UMAMI_SRC is set at build (see Base.astro).
// The director/pilot dispatch DOM events; this module never imports them.
interface Umami {
  track(name: string, data?: Record<string, string | number>): void;
}
export interface BeatDetail {
  index: number;
  el: Element;
}

const seen = new Set<string>();
let egg = false;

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
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a");
    if (a && isContactLink(a)) track("contact", { from: a.closest(".timeline, #story-sheet") ? "rail" : "nav" });
  });
}

export function resetForTest(): void {
  seen.clear();
  egg = false;
}
