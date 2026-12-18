import "../styles/dialog.css";
import { mountChat } from "./chat";

let dialog: HTMLDialogElement | null = null;

// Built once and kept, so closing and reopening resumes the same conversation.
function build(copyJson: string): HTMLDialogElement {
  const root = document.createElement("div");
  root.className = "chat";
  root.dataset.chat = "";
  root.dataset.copy = copyJson;
  root.hidden = true;
  const copy = JSON.parse(copyJson) as { chat: { placeholder: string }; close: string };

  const d = document.createElement("dialog");
  d.className = "cm-dialog ask-dialog";
  d.setAttribute("aria-labelledby", "ask-title");
  d.setAttribute("data-lenis-prevent", "");
  const h2 = document.createElement("h2");
  h2.id = "ask-title";
  h2.className = "t-heading";
  h2.textContent = copy.chat.placeholder;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "cm-close";
  close.setAttribute("aria-label", copy.close);
  close.innerHTML = '<span aria-hidden="true">×</span>';
  close.addEventListener("click", () => d.close());
  d.append(close, h2, root);
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close();
  });
  document.body.append(d);

  mountChat(root);
  const thread = root.querySelector<HTMLElement>("[data-thread]")!;
  // Follow a streaming answer, but never past the question that started it, and stop once the visitor scrolls up.
  let paused = false;
  const stop = () => void (paused = true);
  thread.addEventListener("wheel", stop, { passive: true });
  thread.addEventListener("touchmove", stop, { passive: true });
  new MutationObserver((records) => {
    if (records.some((r) => [...r.addedNodes].some((n) => (n as HTMLElement).classList?.contains("turn")))) paused = false;
    const q = thread.querySelector<HTMLElement>(".turn:last-child .q");
    if (paused || !q) return;
    const qTop = q.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop;
    thread.scrollTop = Math.min(thread.scrollHeight - thread.clientHeight, qTop - 8);
  }).observe(thread, { childList: true, subtree: true, characterData: true });
  return d;
}

export function openAskDialog(copyJson: string, opener: HTMLElement | null): void {
  dialog ??= build(copyJson);
  const d = dialog;
  d.addEventListener("close", () => opener?.focus(), { once: true });
  if (!d.open) d.showModal();
}
