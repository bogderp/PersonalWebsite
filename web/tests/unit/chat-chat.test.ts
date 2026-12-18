// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { ChatClient } from "../../src/chat/client";
import { mountChat, WRITTEN } from "../../src/chat/chat";
import { outcomeView } from "../../src/chat/limits-ui";
import { textThinking } from "../../src/chat/thinking";
import { ChatOutcomeError, type ChatEvent, type ChatStatus } from "../../src/chat/types";
import { openContactModal } from "../../src/contact/modal";

vi.mock("../../src/contact/modal", () => ({ openContactModal: vi.fn(() => Promise.resolve()) }));

const copy = parse(readFileSync(resolve(process.cwd(), "../content/example/ask-agent.yaml"), "utf8"));
const SUGGEST = [
  { question: "What has Bogdan built?", answer: "Written one." },
  { question: "How does he work with agents?", answer: "Written two." },
  { question: "Third question", answer: "Written three." },
];
const LIMITS = { msg_max_chars: 600, turns_per_conv: 7, convs_per_visitor_day: 4 };
const ok = (state: ChatStatus["state"] = "available"): ChatStatus => ({ state, limits: LIMITS });

// The consumer pulling again proves it handled the previous event, so no sleeps are needed.
function controlled() {
  const queue: { ev: ChatEvent; handled: () => void }[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  let prev: (() => void) | null = null;
  const iterable: AsyncIterable<ChatEvent> = {
    [Symbol.asyncIterator]: () => ({
      async next() {
        prev?.();
        prev = null;
        while (!queue.length) {
          if (closed) return { done: true, value: undefined };
          await new Promise<void>((r) => (wake = r));
        }
        const item = queue.shift()!;
        prev = item.handled;
        return { done: false, value: item.ev };
      },
    }),
  };
  return {
    iterable,
    push: (ev: ChatEvent) =>
      new Promise<void>((handled) => {
        queue.push({ ev, handled });
        wake?.();
      }),
    end() {
      closed = true;
      wake?.();
    },
  };
}

type Fake = {
  status: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
};
const fake = (over: Partial<Fake> = {}): Fake & ChatClient =>
  ({
    status: vi.fn(async () => ok()),
    start: vi.fn(async () => "conv-1"),
    send: vi.fn(() => (async function* () {})()),
    ...over,
  }) as never;

const events = (...evs: ChatEvent[]) =>
  vi.fn(() =>
    (async function* () {
      yield* evs;
    })(),
  );
const stream = (...evs: ChatEvent[]) =>
  (async function* () {
    yield* evs;
  })();
const done: ChatEvent = { type: "done", message_id: "m1", refusal: false };

let root: HTMLElement;
const $ = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const input = () => $("[data-chat] [name=message]") as HTMLInputElement;
const sendBtn = () => $("[data-chat] [data-send]") as HTMLButtonElement;
const btn = (label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
const ready = () => vi.waitFor(() => expect(input().disabled).toBe(false));

function mount(client: Fake & ChatClient, deps: Record<string, unknown> = {}) {
  root = document.createElement("div");
  root.setAttribute("data-chat", "");
  root.hidden = true;
  root.dataset.copy = JSON.stringify({ ...copy, suggest: (deps.suggest as unknown[] | undefined) ?? SUGGEST });
  document.body.append(root);
  mountChat(root, { client, ...deps });
}
async function started(client: Fake & ChatClient, deps: Record<string, unknown> = {}) {
  mount(client, deps);
  await ready();
}
function ask(q: string) {
  input().value = q;
  $("[data-chat] form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.mocked(openContactModal).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("streaming", () => {
  it("shows the working line under partial text and removes it on done", async () => {
    const c = fake();
    const s = controlled();
    c.send = vi.fn(() => s.iterable);
    await started(c);
    ask("hi");
    expect(root.querySelector("[data-working]")).toBeNull();
    await s.push({ type: "source", doc_id: "roles", title: "Roles" });
    expect(root.querySelector("[data-working]")).toBeNull();
    await s.push({ type: "text", delta: "Part one" });
    const line = root.querySelector("[data-working]")!;
    expect(line.textContent).toBe(copy.chat.working);
    expect(line.previousElementSibling!.hasAttribute("data-answer")).toBe(true);
    await s.push({ type: "text", delta: " and two" });
    expect(root.querySelectorAll("[data-working]")).toHaveLength(1);
    await s.push(done);
    s.end();
    await ready();
    expect(root.querySelector("[data-working]")).toBeNull();
  });

  it("removes the working line when the stream fails mid-answer", async () => {
    const c = fake();
    c.send = vi.fn(() =>
      (async function* () {
        yield { type: "text", delta: "Partial" } as ChatEvent;
        throw new Error("network");
      })(),
    );
    await started(c);
    ask("hi");
    await vi.waitFor(() => expect(btn(copy.chat.retry)).toBeTruthy());
    expect(root.querySelector("[data-answer]")!.textContent).toBe("Partial");
    expect(root.querySelector("[data-working]")).toBeNull();
  });

  it("text deltas are written with textContent, so '<img onerror=x>' stays text", async () => {
    const c = fake();
    const s = controlled();
    c.send = vi.fn(() => s.iterable);
    await started(c);
    ask("hi");
    await s.push({ type: "text", delta: "<img onerror=x>" });
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector("[data-answer]")!.textContent).toBe("<img onerror=x>");
    s.end();
  });

  it("each text delta is on screen before the next arrives; the reply is never held until done", async () => {
    const c = fake();
    const s = controlled();
    c.send = vi.fn(() => s.iterable);
    await started(c);
    ask("hi");
    const bubble = () => root.querySelector<HTMLElement>("[data-answer]")!;
    await s.push({ type: "text", delta: "Hel" });
    expect(bubble().textContent).toBe("Hel");
    await s.push({ type: "text", delta: "lo, " });
    expect(bubble().textContent).toBe("Hello,");
    await s.push({ type: "text", delta: "world" });
    expect(bubble().textContent).toBe("Hello, world");
    await s.push(done);
    s.end();
  });

  it("source events add chips (title, no link); the final sources event replaces them", async () => {
    const c = fake();
    const s = controlled();
    c.send = vi.fn(() => s.iterable);
    await started(c);
    ask("hi");
    const chips = () => [...root.querySelectorAll("[data-sources] li")].map((l) => l.textContent);
    await s.push({ type: "source", doc_id: "a", title: "Note A" });
    await s.push({ type: "source", doc_id: "b", title: "Note B" });
    expect(chips()).toEqual(["Note A", "Note B"]);
    expect(root.querySelector("[data-sources] a")).toBeNull();
    await s.push({ type: "text", delta: "x" });
    await s.push({ type: "sources", doc_ids: ["b"] });
    expect(chips()).toEqual(["Note B"]);
    expect(root.querySelector<HTMLElement>("[data-sources-slot]")!.hidden).toBe(true);
    await s.push(done);
    expect(root.querySelector<HTMLElement>("[data-sources-slot]")!.hidden).toBe(false);
    s.end();
  });

  it("each answer keeps its own chips directly under it", async () => {
    const c = fake();
    c.send = vi
      .fn()
      .mockReturnValueOnce(stream({ type: "text", delta: "One" }, { type: "source", doc_id: "a", title: "Note A" }, done))
      .mockReturnValueOnce(stream({ type: "text", delta: "Two" }, { type: "source", doc_id: "b", title: "Note B" }, done));
    await started(c);
    ask("first");
    await ready();
    ask("second");
    await vi.waitFor(() => expect(root.querySelectorAll(".turn [data-sources]")).toHaveLength(2));
    const turns = [...root.querySelectorAll(".turn")];
    const chips = turns.map((t) => [...t.querySelectorAll("[data-sources] li")].map((l) => l.textContent));
    expect(chips).toEqual([["Note A"], ["Note B"]]);
    for (const t of turns) expect(t.querySelector(".a")!.nextElementSibling!.hasAttribute("data-sources-slot")).toBe(true);
  });

  it("sources show on every answer and no reply carries an AI label", async () => {
    const c = fake();
    c.send = events({ type: "text", delta: "Answer" }, { type: "sources", doc_ids: ["a"] }, done);
    await started(c);
    ask("hi");
    await vi.waitFor(() => expect(root.querySelector("[data-sources]")).toBeTruthy());
    expect(root.querySelector("[data-sources]")!.textContent).toContain(copy.chat.sources);
    expect(root.querySelector("[data-answer]")!.parentElement!.textContent).not.toMatch(/\bAI\b|agent/i);
  });

  it("a page event is ignored", async () => {
    const c = fake();
    c.send = events({ type: "page", page_id: "p", page: {} } as never, { type: "text", delta: "Fine" }, done);
    await started(c);
    ask("hi");
    await vi.waitFor(() => expect(root.querySelector("[data-answer]")!.textContent).toBe("Fine"));
  });

  it("sends the question, an empty unfocusable honeypot and elapsed", async () => {
    const c = fake();
    c.send = events(done);
    await started(c);
    const hp = root.querySelector<HTMLInputElement>("[name=website]")!;
    expect(hp.value).toBe("");
    expect(hp.closest("[inert]")).toBeTruthy();
    expect(hp.tabIndex).toBe(-1);
    ask("hello");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalled());
    const [id, msg, meta] = c.send.mock.calls[0]!;
    expect([id, msg]).toEqual(["conv-1", "hello"]);
    expect(meta.website).toBe("");
    expect(typeof meta.elapsed).toBe("number");
  });

  it("the Thinking seam gets start, every event and stop", async () => {
    const calls: string[] = [];
    const thinking = {
      start: () => calls.push("start"),
      onEvent: (e: ChatEvent) => calls.push(e.type),
      stop: () => calls.push("stop"),
    };
    const c = fake();
    c.send = events({ type: "source", doc_id: "a", title: "A" }, { type: "text", delta: "x" }, done);
    await started(c, { thinking });
    ask("hi");
    await vi.waitFor(() => expect(calls.at(-1)).toBe("stop"));
    expect(calls).toEqual(["start", "source", "text", "done", "stop"]);
  });

  it("textThinking writes the label into its host and clears it on the first text", () => {
    const host = document.createElement("p");
    host.dataset.label = copy.chat.thinking;
    textThinking.start(host);
    expect(host.textContent).toBe(copy.chat.thinking);
    textThinking.onEvent({ type: "text", delta: "x" });
    expect(host.textContent).toBe("");
  });
});

describe("terms notice and first send", () => {
  it("the input is usable at once, with the terms as a notice and no Start button", async () => {
    const c = fake();
    mount(c);
    await ready();
    expect(root.hidden).toBe(false);
    expect(sendBtn().disabled).toBe(false);
    expect(btn(copy.terms.start)).toBeUndefined();
    expect(root.querySelector("[data-terms] h3")).toBeNull();
    expect(root.querySelector("[data-terms]")!.textContent).toContain(copy.terms.lines[0]);
    expect(c.start).not.toHaveBeenCalled();
  });

  it("the notice's contact link opens the modal", async () => {
    mount(fake());
    await ready();
    btn(copy.terms.contact)!.click();
    expect(openContactModal).toHaveBeenCalledWith({ source: "chat" });
  });

  it("the first send creates the conversation with terms_version, shows thinking first, then hides the notice", async () => {
    const c = fake();
    let release!: () => void;
    c.start = vi.fn(() => new Promise<string>((r) => (release = () => r("conv-1"))));
    c.send = events(done);
    mount(c);
    await ready();
    ask("hi");
    await vi.waitFor(() => expect(root.querySelector(".turn .thinking")).toBeTruthy());
    expect(c.send).not.toHaveBeenCalled();
    release();
    await vi.waitFor(() => expect(c.send).toHaveBeenCalled());
    expect(c.start).toHaveBeenCalledWith(copy.terms.version, expect.any(AbortSignal));
    expect(root.querySelector("[data-terms]")!.hasAttribute("hidden")).toBe(true);
  });

  it("elapsed counts from mount, so a slow proof of work never makes a quick typist look like a bot", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const c = fake();
    c.send = events(done);
    mount(c);
    await ready();
    now = 2000;
    c.start = vi.fn(async () => {
      now += 300;
      return "conv-1";
    });
    ask("hi");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalled());
    expect(c.send.mock.calls[0]![2].elapsed).toBe(2000);
  });

  it("the numbers in the terms come from the status limits, and no digit is typed in copy", async () => {
    expect(copy.terms.lines.join(" ").replace(/\{[a-z_]+\}/g, "")).not.toMatch(/\d/);
    mount(fake());
    await ready();
    const text = root.querySelector("[data-terms]")!.textContent!;
    expect(text).toContain("7 questions");
    expect(text).toContain("4 conversations");
    expect(text).not.toMatch(/[{}]/);
  });

  it("the terms show again on every mount; nothing is written to cookies or localStorage", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const c = fake();
    c.send = events(done);
    await started(c);
    ask("hi");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalled());
    expect(set).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
    document.body.innerHTML = "";
    mount(fake());
    await ready();
    expect(root.querySelector("[data-terms]")!.hasAttribute("hidden")).toBe(false);
  });

  it("a 422 rejected_input for terms_version shows terms.stale and the panel again", async () => {
    const c = fake({
      start: vi.fn(async () => {
        throw new ChatOutcomeError({ outcome: "rejected_input", field: "terms_version" });
      }),
    });
    mount(c);
    await ready();
    ask("hi");
    await vi.waitFor(() => expect(root.textContent).toContain(copy.terms.stale));
    expect(root.querySelector(".turn")).toBeNull();
    expect(root.querySelector("[data-terms]")!.hasAttribute("hidden")).toBe(false);
    expect(input().disabled).toBe(true);
  });

  it("if status is unavailable the panel is replaced by the unavailable line and Start is not offered", async () => {
    mount(fake({ status: vi.fn(async () => ok("unavailable")) }));
    await vi.waitFor(() => expect(root.textContent).toContain(copy.status.unavailable));
    expect(root.querySelector("[data-terms]")).toBeNull();
  });

  it("a failed status request shows the unavailable line with Retry, which checks again", async () => {
    const status = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(ok());
    mount(fake({ status }));
    await vi.waitFor(() => expect(root.textContent).toContain(copy.status.unavailable));
    btn(copy.chat.retry)!.click();
    await ready();
    expect(status).toHaveBeenCalledTimes(2);
  });

  it("start() runs once per conversation, lazily on the first send", async () => {
    const c = fake();
    c.send = vi.fn(() => stream(done));
    await started(c);
    ask("one");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(input().disabled).toBe(false));
    ask("two");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalledTimes(2));
    expect(c.start).toHaveBeenCalledTimes(1);
  });
});

describe("outcomes", () => {
  const withOutcome = async (body: Record<string, unknown>) => {
    const c = fake();
    c.send = events({ type: "outcome", ...body } as ChatEvent);
    await started(c);
    ask("q1");
    return c;
  };

  it("conversation_limit disables input, keeps the thread, offers contact and a new conversation", async () => {
    const c = fake();
    c.send = vi
      .fn()
      .mockReturnValueOnce(stream({ type: "text", delta: "First" }, done))
      .mockReturnValue(stream({ type: "outcome", outcome: "conversation_limit" }));
    await started(c);
    ask("a");
    await vi.waitFor(() => expect(c.send).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(input().disabled).toBe(false));
    ask("b");
    await vi.waitFor(() => expect(root.textContent).toContain(copy.outcomes.conversation_limit.line));
    expect(input().disabled).toBe(true);
    expect(root.textContent).toContain("First");
    expect(btn(copy.chat.contact_button)).toBeTruthy();
    btn(copy.chat.new_conversation)!.click();
    await vi.waitFor(() => expect(input().disabled).toBe(false));
    expect(c.start).toHaveBeenCalledTimes(2);
  });

  it("visitor_daily_limit disables input and shows the reset note 'Resets tomorrow, UTC.'", async () => {
    await withOutcome({ outcome: "visitor_daily_limit" });
    await vi.waitFor(() => expect(root.textContent).toContain("Resets tomorrow, UTC."));
    expect(input().disabled).toBe(true);
  });

  it("rate_slow_down pauses input for retry_after seconds then re-enables", async () => {
    const c = fake();
    c.send = events({ type: "outcome", outcome: "rate_slow_down", retry_after: 5 });
    await started(c);
    const real = globalThis.setTimeout;
    const timers: { fn: () => void; ms: number }[] = [];
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 5000) return timers.push({ fn, ms }) as never;
      return real(fn, ms);
    }) as never);
    ask("q1");
    await vi.waitFor(() => expect(timers).toHaveLength(1));
    expect(root.textContent).toContain(copy.outcomes.rate_slow_down.line);
    expect(input().disabled).toBe(true);
    timers[0]!.fn();
    expect(input().disabled).toBe(false);
    vi.restoreAllMocks();
  });

  it("site_budget_exhausted disables input, offers the large contact, and never shows a dollar sign", async () => {
    await withOutcome({ outcome: "site_budget_exhausted" });
    await vi.waitFor(() => expect(root.textContent).toContain(copy.outcomes.site_budget_exhausted.line));
    expect(input().disabled).toBe(true);
    expect(btn(copy.chat.contact_button)!.hasAttribute("data-large")).toBe(true);
    expect(root.textContent).not.toContain("$");
  });

  it("rejected_input marks the message field aria-invalid with the copy line", async () => {
    await withOutcome({ outcome: "rejected_input", field: "message" });
    await vi.waitFor(() => expect(input().getAttribute("aria-invalid")).toBe("true"));
    expect(root.textContent).toContain(copy.outcomes.rejected_input.line);
    expect(input().disabled).toBe(false);
    expect(input().value).toBe("q1");
  });

  it("agent_unavailable shows Retry; after the second failure it also offers contact", async () => {
    await withOutcome({ outcome: "agent_unavailable" });
    await vi.waitFor(() => expect(btn(copy.chat.retry)).toBeTruthy());
    expect(btn(copy.chat.contact_button)).toBeUndefined();
    btn(copy.chat.retry)!.click();
    await vi.waitFor(() => expect(btn(copy.chat.contact_button)).toBeTruthy());
    expect(btn(copy.chat.retry)).toBeTruthy();
  });

  it("done with refusal true shows the decline and two suggested questions from ask.yaml", async () => {
    const c = fake();
    c.send = events({ type: "sources", doc_ids: [] }, { type: "done", message_id: "m", refusal: true });
    await started(c);
    ask("weather?");
    await vi.waitFor(() => expect(root.textContent).toContain(copy.outcomes.off_topic.line));
    const sugg = [...root.querySelectorAll("[data-suggest] button")].map((b) => b.textContent);
    expect(sugg).toEqual(SUGGEST.slice(0, 2).map((x) => x.question));
    expect(root.querySelector("[data-sources]")).toBeNull();
  });

  it("a suggestion thinks, reveals in ticks, then frees the input: no send, no sources, next question works", async () => {
    const c = fake();
    c.send = events({ type: "sources", doc_ids: [] }, { type: "done", message_id: "m", refusal: true });
    const waits: { ms: number; go: () => void }[] = [];
    const sleep = (ms: number) => new Promise<void>((go) => waits.push({ ms, go }));
    const step = async () => {
      const w = waits.shift()!;
      w.go();
      await new Promise((r) => setTimeout(r, 0));
      return w.ms;
    };
    const suggest = [{ question: "Q one", answer: "a b c d e" }, SUGGEST[1]];
    await started(c, { sleep, random: () => 0.5, suggest });
    ask("weather?");
    await vi.waitFor(() => expect(root.querySelectorAll("[data-suggest] button")).toHaveLength(2));
    const sends = vi.mocked(c.send).mock.calls.length;
    (root.querySelector("[data-suggest] button") as HTMLElement).click();
    const turn = root.querySelectorAll(".turn")[1]!;
    expect(waits.map((w) => w.ms)).toEqual([WRITTEN.thinkMs + 0.5 * WRITTEN.thinkJitterMs]);
    expect(turn.querySelector("[data-answer]")!.textContent).toBe("");
    expect(input().disabled).toBe(true);
    await step();
    expect(turn.querySelector("[data-answer]")!.textContent).toBe("a b");
    expect(turn.querySelector("[data-working]")).not.toBeNull();
    expect(input().disabled).toBe(true);
    await step();
    expect(turn.querySelector("[data-answer]")!.textContent).toBe("a b c d");
    await step();
    expect(turn.querySelector("[data-answer]")!.textContent).toBe("a b c d e");
    await step();
    expect(turn.querySelector("[data-working]")).toBeNull();
    expect(input().disabled).toBe(false);
    expect(turn.querySelector("[data-sources]")).toBeNull();
    expect(vi.mocked(c.send).mock.calls.length).toBe(sends);
    c.send = events({ type: "text", delta: "Live." }, { type: "done", message_id: "m2", refusal: false });
    ask("again?");
    await vi.waitFor(() => expect(root.querySelectorAll(".turn")[2]?.textContent).toContain("Live."));
  });

  it("a refusal with answer text shows that text once, no canned line, plus the two suggestions", async () => {
    const c = fake();
    c.send = events({ type: "text", delta: "Fish are out of scope." }, { type: "done", message_id: "m", refusal: true });
    await started(c);
    ask("i am a fish");
    await vi.waitFor(() => expect(root.querySelectorAll("[data-suggest] button")).toHaveLength(2));
    expect(root.textContent).not.toContain(copy.outcomes.off_topic.line);
    expect(root.querySelector(".turn")!.textContent!.split("Fish are out of scope.")).toHaveLength(2);
  });

  it("a refusal with no suggestions shows no header and no buttons", async () => {
    const c = fake();
    c.send = events({ type: "sources", doc_ids: [] }, { type: "done", message_id: "m", refusal: true });
    await started(c, { suggest: [] });
    ask("weather?");
    await vi.waitFor(() => expect(root.textContent).toContain(copy.outcomes.off_topic.line));
    expect(root.querySelector("[data-suggest]")).toBeNull();
    expect(root.querySelector(".note")).toBeNull();
  });

  it("contact opens the modal with the last question as prefill and the displayed transcript", async () => {
    const c = fake();
    c.send = events({ type: "text", delta: "Answer one" }, { type: "contact", reason: "hire" }, done);
    await started(c);
    ask("Are you hiring?");
    await vi.waitFor(() => expect(btn(copy.chat.contact_button)).toBeTruthy());
    btn(copy.chat.contact_button)!.click();
    expect(openContactModal).toHaveBeenCalledWith({
      source: "chat",
      prefill: "Are you hiring?",
      transcript: "Q: Are you hiring?\nA: Answer one",
    });
  });
  it("contact event adds no second control when the answer already links to contact", async () => {
    const c = fake();
    c.send = events({ type: "text", delta: "Reach him here: [Get in touch](#contact)." }, { type: "contact", reason: "hire" }, done);
    await started(c);
    ask("Are you hiring?");
    await vi.waitFor(() => expect(root.querySelector(".contact-link")).toBeTruthy());
    expect(root.querySelectorAll(".contact-link")).toHaveLength(1);
  });
});

describe("bot_suspected", () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("a rejected proof is never resent: every retry fetches a new challenge", async () => {
    let n = 0;
    const posted: string[] = [];
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/status")) return json(200, ok());
      if (url.endsWith("/challenge"))
        return json(200, { challenge_id: `ch-${++n}`, nonce: "x", bits: 1, expires_in: 120 });
      posted.push(JSON.parse(init!.body as string).challenge_id);
      return json(403, { outcome: "bot_suspected" });
    });
    const client = new ChatClient(fetchFn as never, async () => 1);
    mount(client as never);
    await ready();
    ask("hi");
    await vi.waitFor(() => expect(root.textContent).toContain(copy.outcomes.bot_suspected.line));
    await vi.waitFor(() => expect(input().disabled).toBe(false));
    ask("hi");
    await vi.waitFor(() => expect(posted.length).toBe(4));
    expect(new Set(posted).size).toBe(4);
  });

  it("bot_suspected on send starts a new conversation (new challenge) before the retry resends", async () => {
    const c = fake();
    c.start = vi.fn().mockResolvedValueOnce("conv-1").mockResolvedValueOnce("conv-2");
    c.send = vi
      .fn()
      .mockReturnValueOnce(stream({ type: "outcome", outcome: "bot_suspected" }))
      .mockReturnValue(stream({ type: "text", delta: "ok" }, done));
    await started(c);
    ask("hi");
    await vi.waitFor(() => expect(btn(copy.chat.retry)).toBeTruthy());
    btn(copy.chat.retry)!.click();
    await vi.waitFor(() => expect(c.send).toHaveBeenCalledTimes(2));
    expect(c.start).toHaveBeenCalledTimes(2);
    expect(c.send.mock.calls[1]![0]).toBe("conv-2");
  });
});

describe("outcomeView", () => {
  it("maps each outcome to its copy line and behaviour", () => {
    const v = (o: string, extra = {}) => outcomeView({ outcome: o, ...extra }, copy);
    expect(v("conversation_limit")).toMatchObject({
      line: copy.outcomes.conversation_limit.line,
      disableInput: true,
      offerContact: true,
    });
    expect(v("visitor_daily_limit")).toMatchObject({ disableInput: true, note: "Resets tomorrow, UTC." });
    expect(v("rate_slow_down", { retry_after: 3 })).toMatchObject({ retryAfter: 3, disableInput: true });
    expect(v("site_budget_exhausted")).toMatchObject({ disableInput: true, offerContact: true });
    expect(v("rejected_input")).toMatchObject({ disableInput: false });
    expect(v("no_such_outcome").line).toBe(copy.outcomes.agent_unavailable.line);
  });
});
