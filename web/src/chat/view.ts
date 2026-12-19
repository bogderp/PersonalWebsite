export type ChatCopy = {
  status: { available: string; visitor_limit: string; site_limit: string; unavailable: string };
  outcomes: Record<string, { line: string; note?: string }>;
  terms: { version: number; title: string; lines: string[]; contact: string; stale: string };
  chat: {
    placeholder: string;
    thinking: string;
    send: string;
    new_conversation: string;
    retry: string;
    ask_again: string;
    contact_button: string;
    sources: string;
    working: string;
  };
  suggest: { question: string; answer: string }[];
};

type Props = Record<string, string | boolean | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...kids: (string | Node)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    el.setAttribute(k, v === true ? "" : v);
  }
  // Strings go in as text nodes only: model output must never reach innerHTML.
  el.append(...kids);
  return el;
}

export type Turn = {
  el: HTMLElement;
  answer: HTMLElement;
  thinking: HTMLElement;
  actions: HTMLElement;
  sources: HTMLElement;
};

export type Shell = {
  status: HTMLElement;
  terms: HTMLElement;
  thread: HTMLElement;
  idle: HTMLElement;
  notice: HTMLElement;
  composer: HTMLElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  send: HTMLButtonElement;
  honeypot: HTMLInputElement;
  announce: HTMLElement;
};

export function buildShell(root: HTMLElement, copy: ChatCopy): Shell {
  const input = h("input", {
    name: "message",
    type: "text",
    autocomplete: "off",
    "aria-label": copy.chat.placeholder,
    placeholder: copy.chat.placeholder,
    disabled: true,
  });
  const send = h("button", { type: "submit", class: "btn btn-primary", "data-send": true, disabled: true }, copy.chat.send);
  const honeypot = h("input", { name: "website", type: "text", tabindex: "-1", autocomplete: "off", value: "" });
  const trap = h("div", { class: "trap", "aria-hidden": "true", inert: true }, honeypot);
  const form = h("form", { "data-form": true, novalidate: true }, input, send, trap);
  const composer = h("div", { "data-composer": true }, form);
  const shell: Shell = {
    status: h("div", { "data-status": true, role: "status" }),
    terms: h("section", { "data-terms": true, "aria-label": copy.terms.title }),
    thread: h("div", { "data-thread": true }),
    idle: h("div", { "data-idle": true, "aria-hidden": "true" }),
    notice: h("div", { "data-notice": true, role: "status" }),
    form,
    composer,
    input,
    send,
    honeypot,
    announce: h("p", { class: "visually-hidden", "data-announce": true, role: "status", "aria-live": "polite" }),
  };
  root.replaceChildren(shell.status, shell.thread, shell.idle, shell.notice, shell.composer, shell.terms, shell.announce);
  return shell;
}

export function fill(line: string, limits: Record<string, number>): string {
  return line.replace(/\{(\w+)\}/g, (m, k: string) => (k in limits ? String(limits[k]) : m));
}

// Sources sit under their own answer, so earlier turns keep theirs.
export function addTurn(thread: HTMLElement, question: string, thinkingLabel: string): Turn {
  const sources = h("div", { "data-sources-slot": true });
  const answer = h("div", { "data-answer": true });
  const thinking = h("p", { class: "thinking", "data-label": thinkingLabel, "aria-live": "polite" });
  const actions = h("div", { class: "actions" });
  const el = h(
    "div",
    { class: "turn" },
    h("p", { class: "q", "data-question": true }, question),
    h("div", { class: "a" }, thinking, answer, actions),
    sources,
  );
  thread.append(el);
  return { el, answer, thinking, actions, sources };
}

export function setSources(turn: Turn, label: string, titles: string[]): void {
  if (!titles.length) return turn.sources.replaceChildren();
  turn.sources.replaceChildren(
    h(
      "div",
      { "data-sources": true },
      h("span", { class: "label" }, label),
      h("ul", {}, ...titles.map((t) => h("li", {}, t))),
    ),
  );
}

export function button(label: string, onClick: () => void, extra: Props = {}): HTMLButtonElement {
  const b = h("button", { type: "button", class: "btn btn-secondary", ...extra }, label);
  b.addEventListener("click", onClick);
  return b;
}
