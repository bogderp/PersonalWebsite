// The query makes a private copy: a module shared with ContactForm's script would turn that script into an external file on every page.
import { enhance } from "./enhance?own";
import "../styles/dialog.css";

export interface ContactModalOptions {
  source: "chat" | "form";
  prefill?: string;
  transcript?: string;
}

const MIN = 10;

// Newest transcript lines win when the cap bites; `pad` lifts a short prefill over the API minimum.
export function buildMessage(prefill: string, transcript: string, include: boolean, cap = 5000, pad = ""): string {
  let out = prefill;
  if (include && transcript) {
    const room = prefill ? cap - prefill.length - 2 : cap;
    const kept: string[] = [];
    let used = 0;
    for (const line of transcript.split("\n").reverse()) {
      const next = used + line.length + (kept.length ? 1 : 0);
      if (next > room) break;
      kept.unshift(line);
      used = next;
    }
    if (kept.length) out = prefill ? `${prefill}\n\n${kept.join("\n")}` : kept.join("\n");
  }
  if (out.length > 0 && out.length < MIN && pad) out = `${out}\n${pad}`;
  return out.slice(0, cap);
}

export function openContactModal(opts: ContactModalOptions): Promise<void> {
  const tpl = document.getElementById("contact-modal-tpl") as HTMLTemplateElement | null;
  if (!tpl) return Promise.resolve();

  const opener = document.activeElement as HTMLElement | null;
  const dialog = document.createElement("dialog");
  dialog.className = "cm-dialog";
  dialog.setAttribute("aria-labelledby", "cm-title");
  dialog.setAttribute("data-lenis-prevent", "");
  dialog.append(tpl.content.cloneNode(true));

  const form = dialog.querySelector<HTMLFormElement>("form")!;
  const area = form.querySelector<HTMLTextAreaElement>("textarea")!;
  const row = dialog.querySelector<HTMLElement>("[data-include-row]")!;
  const box = dialog.querySelector<HTMLElement>("[data-include]")!;
  const note = dialog.querySelector<HTMLElement>("[data-note]")!;
  const prefill = opts.prefill ?? "";
  const transcript = opts.transcript ?? "";
  const pad = note.textContent!.trim();

  form.querySelector<HTMLInputElement>("[name=source]")!.value = opts.source;
  area.value = buildMessage(prefill, "", false, 5000, pad);
  note.hidden = !prefill;
  row.hidden = !transcript;

  // Edits survive a toggle: the transcript block is appended or stripped, never regenerated over them.
  let block = "";
  const onToggle = (checked: boolean) => {
    if (checked) {
      block = buildMessage("", transcript, true, 5000 - area.value.length - 2);
      if (block) area.value = `${area.value}\n\n${block}`;
    } else if (block && area.value.endsWith(`\n\n${block}`)) {
      area.value = area.value.slice(0, -(block.length + 2));
      block = "";
    }
  };

  enhance(form);
  dialog.querySelector("[data-close]")!.addEventListener("click", () => dialog.close());

  const mount = () =>
    new Promise<void>((resolve) => {
      dialog.addEventListener("close", () => {
        dialog.remove();
        opener?.focus();
        resolve();
      });
      // Backdrop click: the dialog box itself is the target only outside its padding box.
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) dialog.close();
      });
      document.body.append(dialog);
      dialog.showModal();
      (prefill ? area : form.querySelector<HTMLElement>("input"))!.focus();
    });

  if (!transcript) return mount();
  // Starwind's runtime loads with the modal; it must be live before the box can be clicked.
  return import("@starwind-ui/runtime/checkbox").then((m) => {
    m.createCheckbox(box, { onCheckedChange: onToggle });
    // The runtime's form input is focusable and sits inside role=checkbox, which axe flags as nested interactive.
    const field = box.querySelector("input");
    if (field) box.after(field);
    return mount();
  });
}
