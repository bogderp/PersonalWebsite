import { describe, expect, it } from "vitest";
import { ChatClient, parseSse } from "../../src/chat/client";
import { ChatOutcomeError, type ChatEvent } from "../../src/chat/types";

const enc = new TextEncoder();
const frame = (name: string, data: object) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

async function* chunks(...parts: Uint8Array[]): AsyncIterable<Uint8Array> {
  for (const p of parts) yield p;
}
async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}
function streamOf(...parts: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(typeof p === "string" ? enc.encode(p) : p);
      c.close();
    },
  });
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const sse = (...parts: (string | Uint8Array)[]) =>
  new Response(streamOf(...parts), { status: 200, headers: { "content-type": "text/event-stream" } });

type Call = { url: string; init?: RequestInit | undefined };
function fake(...replies: Response[]) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = replies.shift();
    if (!r) throw new Error(`unexpected request ${url}`);
    return r;
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}
const challenge = (n = "n1") => json({ challenge_id: `id-${n}`, nonce: n, bits: 8, expires_in: 120 });
const solved: string[] = [];
const solveFn = async (nonce: string) => {
  solved.push(nonce);
  return 7;
};
const meta = { website: "", elapsed: 2000 };

describe("parseSse", () => {
  it("parses an event split across chunks and a multibyte char split across chunks", async () => {
    const bytes = enc.encode(frame("text", { delta: "café ☃" }) + frame("done", { message_id: "m", refusal: false }));
    const cut = bytes.indexOf(0xc3) + 1; // inside the two-byte e-acute
    const cut2 = bytes.indexOf(0xe2) + 1; // inside the three-byte snowman
    const events = await collect(
      parseSse(chunks(bytes.slice(0, 10), bytes.slice(10, cut), bytes.slice(cut, cut2), bytes.slice(cut2))),
    );
    expect(events).toEqual([
      { type: "text", delta: "café ☃" },
      { type: "done", message_id: "m", refusal: false },
    ]);
  });

  it("ignores unknown events, including page", async () => {
    const events = await collect(
      parseSse(
        chunks(
          enc.encode(
            frame("page", { page_id: "p", page: {} }) +
              frame("mystery", { a: 1 }) +
              frame("sources", { doc_ids: ["a"] }),
          ),
        ),
      ),
    );
    expect(events).toEqual([{ type: "sources", doc_ids: ["a"] }]);
  });

  it("handles CRLF framing and skips comment lines", async () => {
    const raw = ": keepalive\r\n\r\nevent: text\r\ndata: {\"delta\":\"a\"}\r\n\r\n";
    expect(await collect(parseSse(chunks(enc.encode(raw))))).toEqual([{ type: "text", delta: "a" }]);
  });
});

describe("ChatClient.send", () => {
  it("streams parsed events from the response body", async () => {
    const { fetchFn } = fake(
      sse(frame("text", { delta: "hi" }), frame("source", { doc_id: "d", title: "D" }), frame("done", { message_id: "m", refusal: false })),
    );
    const client = new ChatClient(fetchFn, solveFn);
    const events = await collect(client.send("c1", "hello", meta));
    expect(events.map((e) => e.type)).toEqual(["text", "source", "done"]);
  });

  it("maps a pre-stream JSON body to an outcome event by body, not status", async () => {
    const { fetchFn } = fake(json({ outcome: "conversation_limit" }, 429), json({ outcome: "off_topic" }, 200));
    const client = new ChatClient(fetchFn, solveFn);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "conversation_limit" }]);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "off_topic" }]);
  });

  it("carries retry_after and field through", async () => {
    const { fetchFn } = fake(json({ outcome: "rate_slow_down", retry_after: 5 }, 429), json({ outcome: "rejected_input", field: "message" }, 422));
    const client = new ChatClient(fetchFn, solveFn);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "rate_slow_down", retry_after: 5 }]);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "rejected_input", field: "message" }]);
  });

  it("maps a non-JSON 429 from nginx to rate_slow_down", async () => {
    const html = new Response("<html>429 Too Many Requests</html>", { status: 429, headers: { "content-type": "text/html" } });
    const { fetchFn } = fake(html);
    const client = new ChatClient(fetchFn, solveFn);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "rate_slow_down" }]);
  });

  it("maps other non-JSON failures to agent_unavailable", async () => {
    const { fetchFn } = fake(new Response("bad gateway", { status: 502 }));
    const client = new ChatClient(fetchFn, solveFn);
    expect(await collect(client.send("c", "m", meta))).toEqual([{ type: "outcome", outcome: "agent_unavailable" }]);
  });

  it("a 403 bot_suspected re-solves once with a new challenge and retries the same message", async () => {
    solved.length = 0;
    const { calls, fetchFn } = fake(
      json({ outcome: "bot_suspected" }, 403),
      challenge("fresh"),
      json({ conversation_id: "c2" }),
      sse(frame("done", { message_id: "m", refusal: false })),
    );
    const client = new ChatClient(fetchFn, solveFn);
    client.termsVersion = "v1";
    const events = await collect(client.send("c1", "same message", meta));
    expect(events).toEqual([{ type: "done", message_id: "m", refusal: false }]);
    expect(solved).toEqual(["fresh"]);
    const first = JSON.parse(String(calls[0]!.init?.body));
    const retry = JSON.parse(String(calls[3]!.init?.body));
    expect(first.message).toBe("same message");
    expect(retry.message).toBe("same message");
    expect(retry.conversation_id).toBe("c2");
  });

  it("a second 403 becomes an outcome event, no further retry", async () => {
    const { calls, fetchFn } = fake(
      json({ outcome: "bot_suspected" }, 403),
      challenge(),
      json({ conversation_id: "c2" }),
      json({ outcome: "bot_suspected" }, 403),
    );
    const client = new ChatClient(fetchFn, solveFn);
    client.termsVersion = "v1";
    expect(await collect(client.send("c1", "m", meta))).toEqual([{ type: "outcome", outcome: "bot_suspected" }]);
    expect(calls).toHaveLength(4);
  });

  it("posts conversation_id, message, website and elapsed", async () => {
    const { calls, fetchFn } = fake(sse(frame("done", { message_id: "m", refusal: false })));
    await collect(new ChatClient(fetchFn, solveFn).send("c9", "q", { website: "", elapsed: 1234 }));
    expect(calls[0]!.url).toBe("/api/chat");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ conversation_id: "c9", message: "q", website: "", elapsed: 1234 });
  });
});

describe("ChatClient.start", () => {
  it("posts the solved challenge and terms_version and returns the conversation id", async () => {
    solved.length = 0;
    const { calls, fetchFn } = fake(challenge("abc"), json({ conversation_id: "conv-1" }));
    const id = await new ChatClient(fetchFn, solveFn).start("v3", new AbortController().signal);
    expect(id).toBe("conv-1");
    expect(solved).toEqual(["abc"]);
    expect(calls[1]!.url).toBe("/api/chat/conversation");
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({ challenge_id: "id-abc", counter: 7, terms_version: "v3" });
  });

  it("surfaces a 422 stale terms_version as a typed outcome error", async () => {
    const { fetchFn } = fake(challenge(), json({ outcome: "rejected_input", field: "terms_version" }, 422));
    const err = await new ChatClient(fetchFn, solveFn).start("old", new AbortController().signal).catch((e) => e);
    expect(err).toBeInstanceOf(ChatOutcomeError);
    expect((err as ChatOutcomeError).body).toEqual({ outcome: "rejected_input", field: "terms_version" });
  });

  it("re-solves once on a 403 bot_suspected, then gives up with a typed error", async () => {
    const { calls, fetchFn } = fake(
      challenge("a"),
      json({ outcome: "bot_suspected" }, 403),
      challenge("b"),
      json({ conversation_id: "ok" }),
    );
    expect(await new ChatClient(fetchFn, solveFn).start("v1", new AbortController().signal)).toBe("ok");
    expect(calls).toHaveLength(4);

    const again = fake(challenge(), json({ outcome: "bot_suspected" }, 403), challenge(), json({ outcome: "bot_suspected" }, 403));
    const err = await new ChatClient(again.fetchFn, solveFn).start("v1", new AbortController().signal).catch((e) => e);
    expect(err).toBeInstanceOf(ChatOutcomeError);
    expect(again.calls).toHaveLength(4);
  });

  it("passes the abort signal to every request", async () => {
    const ctl = new AbortController();
    const { calls, fetchFn } = fake(challenge(), json({ conversation_id: "c" }));
    await new ChatClient(fetchFn, solveFn).start("v1", ctl.signal);
    expect(calls.every((c) => c.init?.signal === ctl.signal)).toBe(true);
  });
});

describe("ChatClient.status", () => {
  it("returns the status body", async () => {
    const body = { state: "available", limits: { msg_max_chars: 600, turns_per_conv: 8, convs_per_visitor_day: 3 } };
    const { calls, fetchFn } = fake(json(body));
    expect(await new ChatClient(fetchFn, solveFn).status()).toEqual(body);
    expect(calls[0]!.url).toBe("/api/chat/status");
  });
});

describe("requests", () => {
  it("every request URL starts with /api/chat and sends no credentials", async () => {
    const { calls, fetchFn } = fake(
      challenge(),
      json({ conversation_id: "c" }),
      sse(frame("done", { message_id: "m", refusal: false })),
      json({ state: "available", limits: { msg_max_chars: 1, turns_per_conv: 1, convs_per_visitor_day: 1 } }),
    );
    const client = new ChatClient(fetchFn, solveFn);
    const id = await client.start("v1", new AbortController().signal);
    await collect(client.send(id, "q", meta));
    await client.status();
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.url.startsWith("/api/chat")).toBe(true);
      expect(c.init?.credentials).toBe("omit");
    }
  });
});

// Keeps the union exercised so a renamed event type fails typecheck here.
const _types: ChatEvent["type"][] = ["text", "source", "sources", "contact", "outcome", "done"];
void _types;
