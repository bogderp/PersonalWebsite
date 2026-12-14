// Client side of the making-of egg spoilers: bodies arrive only on reveal, one egg at a time.
import { isOpen, markRevealed } from "./eggs";

export type Loader = (id: string) => Promise<string>;

export const loadBody: Loader = async (id) => {
  const r = await fetch(`/making-of/eggs/${encodeURIComponent(id)}.json`);
  if (!r.ok) throw new Error(`egg ${id}: ${r.status}`);
  return ((await r.json()) as { html: string }).html;
};

/** Swaps one entry's filler for its real text; every other entry is left alone. */
export function showEgg(li: HTMLElement, html: string): void {
  const body = li.querySelector<HTMLElement>("[data-egg-body]")!;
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
