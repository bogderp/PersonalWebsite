// Client side of the making-of egg spoilers: bodies arrive only on reveal, one egg at a time.
import { isOpen, markRevealed } from "./eggs";

export type Loader = (id: string) => Promise<string>;

export const loadBody: Loader = async (id) => {
  const r = await fetch(`/making-of/eggs/${encodeURIComponent(id)}.json`);
  if (!r.ok) throw new Error(`egg ${id}: ${r.status}`);
  return ((await r.json()) as { html: string }).html;
};

/**
 * Redraws a locked entry's filler as rows of dots, one run per filler word, so the shape is the text's and
 * the words are the filler's. Returns a cleanup; the CSS blur stays in place without JS or with reduced motion.
 */
export function dotify(body: HTMLElement): () => void {
  const canvas = document.createElement("canvas");
  canvas.dataset.eggDots = "";
  canvas.setAttribute("aria-hidden", "true");
  body.after(canvas);
  const css = getComputedStyle(document.documentElement);
  const tones = [css.getPropertyValue("--c1").trim() || "#36e0ff", css.getPropertyValue("--c2").trim() || "#9c6bff"];
  const draw = () => {
    const box = body.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    const g = canvas.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    const text = body.firstChild;
    if (!text || text.nodeType !== Node.TEXT_NODE) return;
    const range = document.createRange();
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const m of (text.textContent ?? "").matchAll(/\S+/g)) {
      range.setStart(text, m.index);
      range.setEnd(text, m.index + m[0].length);
      for (const r of range.getClientRects()) {
        const y = r.top - box.top + r.height / 2;
        for (let x = r.left - box.left + 2; x < r.right - box.left - 1; x += 5) {
          g.globalAlpha = 0.45 + rand() * 0.45;
          g.fillStyle = tones[rand() < 0.8 ? 0 : 1]!;
          g.beginPath();
          g.arc(x, y + (rand() - 0.5) * 1.5, 1.3 + rand() * 0.6, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  };
  draw();
  const ro = new ResizeObserver(draw);
  ro.observe(body);
  body.dataset.dots = "";
  return () => {
    ro.disconnect();
    canvas.remove();
    delete body.dataset.dots;
  };
}

const undot = new WeakMap<HTMLElement, () => void>();

/** Swaps one entry's filler for its real text; every other entry is left alone. */
export function showEgg(li: HTMLElement, html: string): void {
  const body = li.querySelector<HTMLElement>("[data-egg-body]")!;
  undot.get(body)?.();
  body.innerHTML = html;
  body.removeAttribute("aria-hidden");
  body.removeAttribute("inert");
  li.dataset.state = "open";
  li.querySelector("[data-egg-reveal]")?.remove();
}

export async function openEgg(li: HTMLElement, load: Loader = loadBody): Promise<boolean> {
  try {
    showEgg(li, await load(li.dataset.egg!));
    return true;
  } catch {
    return false;
  }
}

/** Opens what the visitor already found or chose, and arms the rest of the entries for a confirmed reveal. */
export function initEggs(root: ParentNode = document, load: Loader = loadBody): void {
  const dialog = root.querySelector<HTMLDialogElement>("[data-egg-dialog]");
  const items = [...root.querySelectorAll<HTMLElement>("[data-egg]")];
  let asking: HTMLElement | null = null;
  for (const li of items) {
    if (isOpen(li.dataset.egg!)) {
      void openEgg(li, load);
      continue;
    }
    const body = li.querySelector<HTMLElement>("[data-egg-body]");
    if (body && typeof ResizeObserver !== "undefined" && !matchMedia("(prefers-reduced-motion: reduce)").matches) undot.set(body, dotify(body));
    const btn = li.querySelector<HTMLButtonElement>("[data-egg-reveal]");
    if (!btn || !dialog) continue;
    btn.hidden = false;
    btn.addEventListener("click", () => {
      asking = li;
      dialog.querySelector("[data-egg-ask]")!.textContent = `This spoils the egg “${li.dataset.teaser}”. Show it?`;
      dialog.showModal();
    });
  }
  if (!dialog) return;
  const status = root.querySelector<HTMLElement>("[data-egg-status]");
  dialog.addEventListener("close", () => {
    const li = asking;
    asking = null;
    if (dialog.returnValue !== "show" || !li) return;
    void openEgg(li, load).then((ok) => {
      if (ok) {
        markRevealed(li.dataset.egg!);
        li.querySelector<HTMLElement>("[data-egg-body]")?.focus();
      } else if (status) status.textContent = "That one would not load. Try again in a moment.";
    });
  });
}
