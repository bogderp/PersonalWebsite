import { solve } from "./pow";
import {
  ChatOutcomeError,
  type Challenge,
  type ChatEvent,
  type ChatStatus,
  type OutcomeBody,
  type SendMeta,
} from "./types";

function toEvent(name: string, data: any): ChatEvent | null {
  switch (name) {
    case "text":
    case "source":
    case "sources":
    case "contact":
    case "outcome":
    case "done":
      return { type: name, ...data } as ChatEvent;
    default:
      return null; // includes the reserved `page`
  }
}

function parseFrame(frame: string): ChatEvent | null {
  let name = "message";
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  try {
    return toEvent(name, JSON.parse(data.join("\n")));
  } catch {
    return null;
  }
}

export async function* parseSse(chunks: AsyncIterable<Uint8Array>): AsyncIterable<ChatEvent> {
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of chunks) {
    buf += decoder.decode(chunk, { stream: true });
    for (;;) {
      const m = /\r?\n\r?\n/.exec(buf);
      if (!m) break;
      const ev = parseFrame(buf.slice(0, m.index));
      buf = buf.slice(m.index + m[0].length);
      if (ev) yield ev;
    }
  }
  buf += decoder.decode();
  const tail = buf.trim() ? parseFrame(buf) : null;
  if (tail) yield tail;
}

async function* readBody(body: ReadableStream<Uint8Array>): AsyncIterable<Uint8Array> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

// Outcome comes from the body; the status only matters for bodies nginx wrote.
async function outcomeOf(res: Response): Promise<OutcomeBody> {
  if (isJson(res)) {
    try {
      const body = await res.json();
      if (body && typeof body.outcome === "string") return body as OutcomeBody;
    } catch {
      // fall through to the status mapping
    }
  }
  return { outcome: res.status === 429 ? "rate_slow_down" : "agent_unavailable" };
}

type Solve = (nonce: string, bits: number, signal?: AbortSignal) => Promise<number>;

export class ChatClient {
  /** Remembered from start() so send() can re-solve after a 403. */
  termsVersion = "";

  constructor(
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
    private readonly solveFn: Solve = solve,
  ) {}

  private request(
    url: string,
    init: Omit<RequestInit, "signal"> & { signal?: AbortSignal | undefined } = {},
  ): Promise<Response> {
    const { signal, ...rest } = init;
    return this.fetchFn(url, { ...rest, ...(signal ? { signal } : {}), credentials: "omit" });
  }

  private post(url: string, body: object, signal?: AbortSignal): Promise<Response> {
    return this.request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  }

  async status(signal?: AbortSignal): Promise<ChatStatus> {
    const res = await this.request("/api/chat/status", { signal });
    if (!res.ok) throw new ChatOutcomeError(await outcomeOf(res));
    return res.json();
  }

  async start(termsVersion: string, signal: AbortSignal): Promise<string> {
    this.termsVersion = termsVersion;
    let last: OutcomeBody = { outcome: "agent_unavailable" };
    for (let attempt = 0; attempt < 2; attempt++) {
      const ch = await this.request("/api/chat/challenge", { signal });
      if (!ch.ok) throw new ChatOutcomeError(await outcomeOf(ch));
      const c = (await ch.json()) as Challenge;
      const counter = await this.solveFn(c.nonce, c.bits, signal);
      const res = await this.post(
        "/api/chat/conversation",
        { challenge_id: c.challenge_id, counter, terms_version: termsVersion },
        signal,
      );
      if (res.ok) return (await res.json()).conversation_id as string;
      last = await outcomeOf(res);
      if (!(res.status === 403 && last.outcome === "bot_suspected")) break;
    }
    throw new ChatOutcomeError(last);
  }

  async *send(
    conversationId: string,
    message: string,
    meta: SendMeta,
    signal?: AbortSignal,
  ): AsyncIterable<ChatEvent> {
    let id = conversationId;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.post("/api/chat", { conversation_id: id, message, ...meta }, signal);
      const streaming = res.ok && !isJson(res) && res.body;
      if (streaming) {
        yield* parseSse(readBody(res.body!));
        return;
      }
      const body = await outcomeOf(res);
      if (res.status === 403 && body.outcome === "bot_suspected" && attempt === 0 && signal?.aborted !== true) {
        try {
          id = await this.start(this.termsVersion, signal ?? new AbortController().signal);
          continue;
        } catch (e) {
          if (!(e instanceof ChatOutcomeError)) throw e;
          yield { type: "outcome", ...e.body };
          return;
        }
      }
      yield { type: "outcome", ...body };
      return;
    }
  }
}
