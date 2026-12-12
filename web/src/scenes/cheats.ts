// Cheat menu, opened from the unlock button. Lazy: first open fetches this file.
import { loadChunk } from "../lib/chunk";
import { setUnlocked } from "./konami";

let panel: HTMLElement | null = null;
let fps: HTMLElement | null = null;
let fpsRaf = 0;

function toggleFps(on: boolean) {
  cancelAnimationFrame(fpsRaf);
  fps?.remove();
  fps = null;
  if (!on) return;
  fps = document.createElement("div");
  fps.className = "cheat-fps";
  fps.setAttribute("aria-hidden", "true");
  document.body.append(fps);
  let n = 0;
  let t0 = performance.now();
  const loop = (now: number) => {
    n++;
    if (now - t0 >= 500) {
      fps!.textContent = `${Math.round((n * 1000) / (now - t0))} fps`;
      [n, t0] = [0, now];
    }
    fpsRaf = requestAnimationFrame(loop);
  };
  fpsRaf = requestAnimationFrame(loop);
}

const beatLabel = (el: HTMLElement, i: number) =>
  el.querySelector("h1, h2, h3")?.textContent?.trim() || `${el.dataset.formation ?? "beat"} ${i + 1}`;

// Keyed by the director's data-egg-here.
const EGG_HINTS: Record<string, { riddle: string }> = {
  pilot: { riddle: "Something's hidden here. What do helicopters do?" },
};

let eggWatch: MutationObserver | null = null;

export function closeMenu(btn: HTMLElement) {
  eggWatch?.disconnect();
  eggWatch = null;
  panel?.remove();
  panel = null;
  btn.setAttribute("aria-expanded", "false");
  btn.focus({ preventScroll: true });
}

export function toggleMenu(btn: HTMLElement): void {
  if (panel) return closeMenu(btn);
  const p = (panel = document.createElement("div"));
  p.className = "cheat-panel";
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-label", "Cheat menu");
  btn.setAttribute("aria-expanded", "true");
  const item = (label: string, onClick: (b: HTMLButtonElement) => void, pressed?: boolean) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
    b.addEventListener("click", () => onClick(b));
    p.append(b);
    return b;
  };
  const flip = (b: HTMLButtonElement, f: (on: boolean) => void) => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    f(on);
  };
  // Follows the section while open; a fresh <p> each time replays its pulse and type-in.
  const slot = document.createElement("div");
  slot.className = "cheat-hint-slot";
  slot.setAttribute("aria-live", "polite");
  const inner = document.createElement("div");
  slot.append(inner);
  let shown = "";
  const syncHint = () => {
    const id = document.documentElement.dataset.eggHere ?? "";
    if (id === shown) return;
    shown = id;
    const egg = EGG_HINTS[id];
    if (!egg) {
      slot.classList.remove("open");
      // Keep the text until the collapse finishes, unless a hint came back meanwhile.
      const clear = () => !slot.classList.contains("open") && inner.replaceChildren();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) clear();
      else slot.addEventListener("transitionend", clear, { once: true });
      return;
    }
    const hint = document.createElement("p");
    hint.className = "cheat-hint";
    hint.setAttribute("aria-label", egg.riddle);
    [...egg.riddle].forEach((ch, i) => {
      const c = document.createElement("span");
      c.textContent = ch;
      c.setAttribute("aria-hidden", "true");
      c.style.setProperty("--i", String(i));
      hint.append(c);
    });
    inner.replaceChildren(hint);
    requestAnimationFrame(() => slot.classList.add("open"));
  };
  syncHint();
  eggWatch = new MutationObserver(syncHint);
  eggWatch.observe(document.documentElement, { attributeFilter: ["data-egg-here"] });
  item("Play arcade again", async () => {
    closeMenu(btn);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !window.__particles?.screen) return (await loadChunk(() => import("./konami-ui"))).calmMessage(reduced);
    void loadChunk(() => import("../particles/loaders").then((m) => m.loadArcade())).then((a) => a.startArcade(window.__particles));
  });
  const beats = [...document.querySelectorAll<HTMLElement>("article.beat")];
  if (beats.length) {
    const label = document.createElement("label");
    label.textContent = "Jump to a formation";
    const sel = document.createElement("select");
    sel.append(new Option("Choose...", ""));
    beats.forEach((el, i) => sel.append(new Option(beatLabel(el, i), String(i))));
    sel.addEventListener("change", () => {
      const el = beats[Number(sel.value)];
      if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      closeMenu(btn);
    });
    label.append(sel);
    p.append(label);
  }
  item("Show FPS", (b) => flip(b, toggleFps), !!fps);
  item("Slow motion", (b) => flip(b, (on) => window.__particles?.slow(on ? 0.25 : 1)), false);
  item("Particles only (hide text)", (b) => flip(b, (on) => (document.documentElement.toggleAttribute("data-cheat-bare", on))), document.documentElement.hasAttribute("data-cheat-bare"));
  item("Re-lock", () => {
    setUnlocked(false);
    toggleFps(false);
    window.__particles?.slow(1);
    document.documentElement.removeAttribute("data-cheat-bare");
    eggWatch?.disconnect();
    eggWatch = null;
    panel?.remove();
    panel = null;
    btn.remove();
  });
  p.append(slot);
  p.addEventListener("keydown", (e) => e.key === "Escape" && (e.stopPropagation(), closeMenu(btn)));
  document.addEventListener("keydown", (e) => e.key === "Escape" && panel && closeMenu(btn), { once: true });
  document.body.append(p);
  p.querySelector<HTMLElement>("button")!.focus();
}
