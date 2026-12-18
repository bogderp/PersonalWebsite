import "./chat.css";
import { openContactModal } from "../contact/modal";
import { ChatClient } from "./client";
import { outcomeView } from "./limits-ui";
import { textThinking, type Thinking } from "./thinking";
import { canParticle, particleThinking } from "./thinking-particles";
import { replayClient } from "./thinking-replay";
import { ChatOutcomeError, type ChatEvent, type OutcomeBody } from "./types";
import { addTurn, button, buildShell, fill, h, setSources, type ChatCopy, type Turn } from "./view";

export type ChatDeps = { client?: ChatClient; thinking?: Thinking };

const FALLBACK_RETRY_S = 3;

export function mountChat(root: HTMLElement, deps: ChatDeps = {}): void {
  const copy = JSON.parse(root.dataset.copy ?? "{}") as ChatCopy;
  const replay = new URLSearchParams(location.search).get("thinking") === "replay";
  const client = deps.client ?? (replay ? replayClient() : new ChatClient());
  const thinking = deps.thinking ?? (canParticle() ? particleThinking : textThinking);
  const shell = buildShell(root, copy);
  const { input, send, thread, notice } = shell;

  let conv: string | null = null;
  let busy = false;
  let failures = 0;
  let lastQuestion = "";
  let usableAt = 0;
  let sentFirst = false;
  let pause: ReturnType<typeof setTimeout> | undefined;
  let limits: Record<string, number> = {};

  const setUsable = (on: boolean) => {
    input.disabled = !on;
    send.disabled = !on;
  };
  const clearNotice = () => {
    notice.replaceChildren();
    input.removeAttribute("aria-invalid");
  };
  const contactButton = (turnPrefill = true, large = false) =>
    button(copy.chat.contact_button, () => void openContact(turnPrefill), large ? { "data-large": true } : {});

  // Built from what is on screen, so a removed failed turn never reaches the message.
  function transcript(): string {
    return [...thread.querySelectorAll(".turn")]
      .map((t) => {
        const q = t.querySelector("[data-question]")?.textContent ?? "";
        const a = t.querySelector("[data-answer]")?.textContent ?? "";
        return `Q: ${q}\nA: ${a}`;
      })
      .join("\n");
  }
  function openContact(withContext: boolean): Promise<void> {
    if (!withContext || !lastQuestion) return openContactModal({ source: "chat" });
    return openContactModal({ source: "chat", prefill: lastQuestion, transcript: transcript() });
  }

  function showLine(line: string, note?: string): void {
    clearNotice();
    notice.append(h("p", { class: "line" }, line));
    if (note) notice.append(h("p", { class: "note muted" }, note));
  }

  function showTerms(): void {
    const { terms } = shell;
    const lines = copy.terms.lines.map((l) => h("p", {}, fill(l, limits)));
    const start = button(copy.terms.start, () => void onStart(start), { class: "btn btn-primary", "data-start": true });
    terms.replaceChildren(
      h("h3", { class: "t-subhead" }, copy.terms.title),
      ...lines,
      h("div", { class: "terms-actions" }, button(copy.terms.contact, () => void openContactModal({ source: "chat" })), start),
    );
    terms.hidden = false;
    if (!terms.isConnected) root.insertBefore(terms, thread);
  }

  function showUnavailable(line: string, retry: boolean): void {
    shell.terms.remove();
    shell.form.hidden = true;
    shell.status.replaceChildren(h("p", {}, line), contactButton(false));
    if (retry) shell.status.append(button(copy.chat.retry, () => void init()));
  }

  // Resolves false after showing why; a bad proof leaves Start pressable, which fetches a fresh challenge.
  async function openConversation(): Promise<boolean> {
    try {
      conv = await client.start(copy.terms.version, new AbortController().signal);
      failures = 0;
      return true;
    } catch (e) {
      const body: OutcomeBody = e instanceof ChatOutcomeError ? e.body : { outcome: "agent_unavailable" };
      if (body.outcome === "rejected_input" && body.field === "terms_version") {
        showLine(copy.terms.stale);
        shell.terms.hidden = false;
        setUsable(false);
        return false;
      }
      showLine(outcomeView(body, copy).line);
      return false;
    }
  }

  async function onStart(startBtn: HTMLButtonElement): Promise<void> {
    startBtn.disabled = true;
    const ok = await openConversation();
    startBtn.disabled = false;
    if (!ok) return;
    clearNotice();
    shell.terms.hidden = true;
    setUsable(true);
    usableAt = performance.now();
    input.focus();
  }

  async function newConversation(): Promise<void> {
    if (!(await openConversation())) return;
    clearNotice();
    setUsable(true);
    input.focus();
  }

  function decline(turn: Turn): void {
    const entry = copy.outcomes.off_topic!;
    turn.actions.append(h("p", { class: "decline" }, entry.line));
    if (entry.note) turn.actions.append(h("p", { class: "note muted" }, entry.note));
    const row = h("div", { "data-suggest": true });
    for (const q of copy.suggest.slice(0, 2)) row.append(button(q, () => void ask(q)));
    turn.actions.append(row);
  }

  function handleOutcome(body: OutcomeBody, turn: Turn, question: string): void {
    const v = outcomeView(body, copy);
    // A turn that produced no answer is dropped; the question goes back in the box.
    if (!turn.answer.textContent) turn.el.remove();
    input.value = question;
    showLine(v.line, v.note);
    setUsable(!v.disableInput);

    switch (body.outcome) {
      case "rejected_input":
        input.setAttribute("aria-invalid", "true");
        break;
      case "conversation_limit":
        notice.append(button(copy.chat.new_conversation, () => void newConversation()));
        break;
      case "agent_unavailable":
        failures += 1;
        notice.append(button(copy.chat.retry, () => void ask(question)));
        break;
      case "bot_suspected":
        conv = null;
        notice.append(button(copy.chat.retry, () => void ask(question)));
        break;
      case "rate_slow_down":
        clearTimeout(pause);
        pause = setTimeout(() => {
          clearNotice();
          setUsable(true);
        }, (v.retryAfter ?? FALLBACK_RETRY_S) * 1000);
        break;
    }
    if (v.offerContact || (body.outcome === "agent_unavailable" && failures >= 2)) {
      notice.append(contactButton(true, body.outcome === "site_budget_exhausted"));
    }
  }

  async function ask(question: string): Promise<void> {
    if (busy) return;
    busy = true;
    lastQuestion = question;
    clearNotice();
    setUsable(false);
    if (!conv && !(await openConversation())) {
      busy = false;
      input.value = question;
      setUsable(shell.terms.hasAttribute("hidden"));
      return;
    }
    input.value = "";
    const turn = addTurn(thread, question, copy.chat.thinking);
    turn.el.scrollIntoView?.({ block: "nearest" });
    const titles = new Map<string, string>();
    const meta = { website: shell.honeypot.value, elapsed: sentFirst ? null : Math.round(performance.now() - usableAt) };
    sentFirst = true;
    thinking.start(turn.thinking);
    let finished = false;
    try {
      for await (const ev of client.send(conv!, question, meta)) {
        thinking.onEvent(ev);
        finished = handle(ev, turn, titles, question) || finished;
      }
      if (!finished) handleOutcome({ outcome: "agent_unavailable" }, turn, question);
    } catch {
      handleOutcome({ outcome: "agent_unavailable" }, turn, question);
    } finally {
      thinking.stop();
      busy = false;
    }
  }

  // Returns true when the event ended the turn.
  function handle(ev: ChatEvent, turn: Turn, titles: Map<string, string>, question: string): boolean {
    switch (ev.type) {
      case "text":
        turn.answer.append(ev.delta);
        return false;
      case "source":
        titles.set(ev.doc_id, ev.title);
        setSources(turn, copy.chat.sources, [...titles.values()]);
        return false;
      case "sources":
        setSources(turn, copy.chat.sources, ev.doc_ids.map((id) => titles.get(id) ?? id));
        return false;
      case "contact":
        if (!turn.actions.querySelector("button[data-contact]")) {
          const b = contactButton();
          b.setAttribute("data-contact", "");
          turn.actions.append(b);
        }
        return false;
      case "outcome":
        handleOutcome(ev, turn, question);
        return true;
      case "done":
        failures = 0;
        if (ev.refusal) decline(turn);
        shell.announce.textContent = turn.answer.textContent;
        setUsable(true);
        return true;
      default:
        return false;
    }
  }

  shell.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q) void ask(q);
  });

  async function init(): Promise<void> {
    shell.status.replaceChildren();
    shell.form.hidden = false;
    let status;
    try {
      status = await client.status();
    } catch {
      status = null;
    }
    root.hidden = false;
    if (!status || status.state === "unavailable") return showUnavailable(copy.status.unavailable, true);
    if (status.state === "site_limit") return showUnavailable(copy.status.site_limit, false);
    limits = status.limits;
    input.maxLength = status.limits.msg_max_chars;
    showTerms();
  }

  void init();
}
