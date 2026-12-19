import "./chat.css";
import { openContactModal } from "../contact/modal";
import { ChatClient } from "./client";
import { outcomeView } from "./limits-ui";
import { textThinking, type Thinking } from "./thinking";
import { canParticle, particleThinking } from "./thinking-particles";
import { replayClient } from "./thinking-replay";
import { ChatOutcomeError, type ChatEvent, type OutcomeBody } from "./types";
import { renderMarkdown } from "./markdown";
import { flyIn, pushUp } from "./send-motion";
import { addTurn, button, buildShell, fill, h, setSources, type ChatCopy, type Turn } from "./view";

// `initial` is sent once the chat is usable; `priorMs` is time already spent typing it elsewhere.
export type ChatDeps = { client?: ChatClient; thinking?: Thinking; initial?: string; priorMs?: number; sleep?: (ms: number) => Promise<void>; random?: () => number };

// Pacing of the owner's written answers: thinking ~1.2-2s, then ~2 words per ~45ms like a live stream.
export const WRITTEN = { thinkMs: 1200, thinkJitterMs: 800, calmThinkMs: 250, wordsPerTick: 2, tickMs: 35, tickJitterMs: 25 };

const FALLBACK_RETRY_S = 3;

export function mountChat(root: HTMLElement, deps: ChatDeps = {}): void {
  const copy = JSON.parse(root.dataset.copy ?? "{}") as ChatCopy;
  const replay = new URLSearchParams(location.search).get("thinking") === "replay";
  const client = deps.client ?? (replay ? replayClient() : new ChatClient());
  const thinking = deps.thinking ?? (canParticle() ? particleThinking : textThinking);
  const shell = buildShell(root, copy);
  const { input, send, thread, notice } = shell;
  // /ask: the orb is the page's backdrop, not a thread entry, and the thread scrolls inside the page.
  const backdrop = "backdrop" in root.dataset && thinking === particleThinking;
  const bg = h("div", { "data-chat-bg": true, "data-state": "idle", "aria-hidden": "true" });
  if (backdrop) document.body.prepend(bg);

  let conv: string | null = null;
  let busy = false;
  let failures = 0;
  let stale = false;
  let lastQuestion = "";
  const mountedAt = performance.now() - (deps.priorMs ?? 0);
  const answers = new WeakMap<HTMLElement, string>();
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
  const inlineContact = () => {
    return button(copy.chat.contact_button, () => void openContact(true), { class: "contact-link", "data-contact": true });
  };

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
    const link = button(copy.terms.contact, () => void openContactModal({ source: "chat" }), { class: "link", "data-terms-contact": true });
    const lines = copy.terms.lines.map((l) => h("p", {}, fill(l, limits)));
    terms.replaceChildren(...lines, link);
    terms.hidden = false;
  }

  function showUnavailable(line: string, retry: boolean, tone = "unavailable"): void {
    shell.terms.remove();
    shell.form.hidden = true;
    shell.status.replaceChildren(h("p", {}, h("span", { class: "status-dot", "data-tone": tone, "aria-hidden": "true" }), line), contactButton(false));
    if (retry) shell.status.append(button(copy.chat.retry, () => void init()));
  }

  // Resolves false after showing why; sending again fetches a fresh challenge.
  async function openConversation(): Promise<boolean> {
    try {
      conv = await client.start(copy.terms.version, new AbortController().signal);
      failures = 0;
      shell.terms.hidden = true;
      return true;
    } catch (e) {
      const body: OutcomeBody = e instanceof ChatOutcomeError ? e.body : { outcome: "agent_unavailable" };
      if (body.outcome === "rejected_input" && body.field === "terms_version") {
        showLine(copy.terms.stale);
        stale = true;
        setUsable(false);
        return false;
      }
      showLine(outcomeView(body, copy).line);
      return false;
    }
  }

  async function newConversation(): Promise<void> {
    if (!(await openConversation())) return;
    clearNotice();
    setUsable(true);
    input.focus();
  }

  // The model's own redirect stands alone; the canned line only fills an empty answer.
  function decline(turn: Turn): void {
    const entry = copy.outcomes.off_topic!;
    const picks = copy.suggest.slice(0, 2);
    if (!turn.answer.textContent) turn.actions.append(h("p", { class: "decline" }, entry.line));
    if (!picks.length) return;
    if (entry.note) turn.actions.append(h("p", { class: "note muted" }, entry.note));
    const row = h("div", { "data-suggest": true });
    for (const p of picks) row.append(button(p.question, () => showWritten(p.question, p.answer)));
    turn.actions.append(row);
  }

  // The owner's written answer, played through the live-answer path: thinking, then a paced reveal. No request.
  async function showWritten(question: string, answer: string): Promise<void> {
    if (busy) return;
    busy = true;
    clearNotice();
    setUsable(false);
    shell.terms.hidden = true;
    root.dataset.started = "";
    const inputBox = input.getBoundingClientRect();
    const earlier = [...thread.querySelectorAll<HTMLElement>(".turn")];
    const turn = addTurn(thread, question, copy.chat.thinking);
    if (backdrop) pushUp(thread, turn.el, earlier);
    else turn.el.scrollIntoView?.({ block: "nearest" });
    flyIn(turn.el.querySelector<HTMLElement>(".q")!, inputBox);
    beginThinking(turn);
    const calm = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const rand = deps.random ?? Math.random;
    try {
      await sleep(calm ? WRITTEN.calmThinkMs : WRITTEN.thinkMs + rand() * WRITTEN.thinkJitterMs);
      const chunks = calm ? [answer] : answer.match(/\S+\s*/g) ?? [answer];
      for (let i = 0; i < chunks.length; i += WRITTEN.wordsPerTick) {
        const ev: ChatEvent = { type: "text", delta: chunks.slice(i, i + WRITTEN.wordsPerTick).join("") };
        thinking.onEvent(ev);
        handle(ev, turn, new Map(), question);
        if (!calm) await sleep(WRITTEN.tickMs + rand() * WRITTEN.tickJitterMs);
      }
      const done: ChatEvent = { type: "done", message_id: "written", refusal: false };
      thinking.onEvent(done);
      handle(done, turn, new Map(), question);
    } finally {
      settle(turn);
      input.focus();
    }
  }

  function beginThinking(turn: Turn): void {
    if (backdrop) {
      turn.thinking.replaceChildren(h("span", { class: "visually-hidden" }, copy.chat.thinking));
      bg.dataset.state = "thinking";
      thinking.start(bg);
    } else thinking.start(turn.thinking);
  }

  function settle(turn: Turn): void {
    turn.el.querySelector("[data-working]")?.remove();
    thinking.stop();
    busy = false;
    if (backdrop) {
      bg.dataset.state = "idle";
      turn.thinking.replaceChildren();
    }
    idleAfter(backdrop ? bg : turn.thinking);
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
    // Taken before the proof of work, so a slow solve never counts as human typing time.
    const meta = { website: shell.honeypot.value, elapsed: Math.round(performance.now() - mountedAt) };
    input.value = "";
    root.dataset.started = "";
    // Out of the way at send, so the composer is pinned to the foot before the conversation opens.
    shell.terms.hidden = true;
    const inputBox = input.getBoundingClientRect();
    const earlier = [...thread.querySelectorAll<HTMLElement>(".turn")];
    const turn = addTurn(thread, question, copy.chat.thinking);
    if (backdrop) pushUp(thread, turn.el, earlier);
    else turn.el.scrollIntoView?.({ block: "nearest" });
    flyIn(turn.el.querySelector<HTMLElement>(".q")!, inputBox);
    const titles = new Map<string, string>();
    beginThinking(turn);
    let finished = false;
    try {
      if (!conv && !(await openConversation())) {
        turn.el.remove();
        input.value = question;
        if (shell.terms.isConnected) shell.terms.hidden = false;
        setUsable(!stale);
        return;
      }
      for await (const ev of client.send(conv!, question, meta)) {
        thinking.onEvent(ev);
        finished = handle(ev, turn, titles, question) || finished;
      }
      if (!finished) handleOutcome({ outcome: "agent_unavailable" }, turn, question);
    } catch {
      handleOutcome({ outcome: "agent_unavailable" }, turn, question);
    } finally {
      settle(turn);
    }
  }

  // The orb is the page's one character: it idles in its own slot whenever no turn is thinking.
  const idles = ("idle" in root.dataset || backdrop) && thinking === particleThinking;
  const startIdle = () => {
    if (idles && !busy) thinking.start(backdrop ? bg : shell.idle);
  };
  // The turn's orb finishes its exit animation first; starting sooner would cut it short.
  function idleAfter(host: HTMLElement): void {
    if (!idles) return;
    const mo = new MutationObserver(() => {
      if (host.querySelector("canvas")) return;
      mo.disconnect();
      startIdle();
    });
    mo.observe(host, { childList: true });
  }

  // Returns true when the event ended the turn.
  function handle(ev: ChatEvent, turn: Turn, titles: Map<string, string>, question: string): boolean {
    switch (ev.type) {
      case "text":
        answers.set(turn.answer, (answers.get(turn.answer) ?? "") + ev.delta);
        renderMarkdown(answers.get(turn.answer)!, turn.answer, { contactLabel: copy.chat.contact_button, onContact: () => void openContact(true) });
        if (backdrop) bg.dataset.state = "streaming";
        if (turn.answer.textContent && !turn.el.querySelector("[data-working]")) {
          // Hidden from screen readers: the finished answer is announced on done.
          turn.answer.after(h("p", { class: "working", "data-working": true, "aria-hidden": "true" }, copy.chat.working));
        }
        return false;
      case "source":
        titles.set(ev.doc_id, ev.title);
        setSources(turn, copy.chat.sources, [...titles.values()]);
        turn.sources.hidden = true; // chips appear with the finished answer, not above an empty card
        return false;
      case "sources":
        setSources(turn, copy.chat.sources, ev.doc_ids.map((id) => titles.get(id) ?? id));
        turn.sources.hidden = true;
        return false;
      case "contact":
        // The answer may already carry its own [..](#contact) link; one contact control per turn.
        if (!turn.actions.querySelector("button[data-contact]") && !turn.answer.querySelector(".contact-link")) {
          turn.actions.append(inlineContact());
        }
        return false;
      case "outcome":
        turn.el.querySelector("[data-working]")?.remove();
        handleOutcome(ev, turn, question);
        return true;
      case "done":
        turn.el.querySelector("[data-working]")?.remove();
        failures = 0;
        turn.sources.hidden = false;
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

  async function init(): Promise<boolean> {
    shell.status.replaceChildren();
    shell.form.hidden = false;
    let status;
    try {
      status = await client.status();
    } catch {
      status = null;
    }
    root.hidden = false;
    if (!status || status.state === "unavailable") return showUnavailable(copy.status.unavailable, true), false;
    if (status.state === "site_limit") return showUnavailable(copy.status.site_limit, false, "site_limit"), false;
    if (status.state === "visitor_limit") return showUnavailable(copy.status.visitor_limit, false, "visitor_limit"), false;
    limits = status.limits;
    input.maxLength = status.limits.msg_max_chars;
    showTerms();
    if (!conv) setUsable(true);
    if (!deps.initial) startIdle();
    return true;
  }

  void init().then((ok) => {
    if (ok && deps.initial) void ask(deps.initial);
  });
}
