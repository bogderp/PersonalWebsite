# Ask agent: design

Date: 2026-12-17. Branch: `ask-agent`.

This document replaces the agent endpoint bullet and the "Stack variables" list in
`2026-12-09-site-rewrite-design.md`. Where the two disagree, this one wins. It is
self-contained: a builder can plan from it alone.

Every decision is tagged. **owner** means the owner said it. **lead's call** means the
lead decided for him with a one-line reason, and he can overrule it. Nothing tagged
lead's call has been agreed to by the owner.

## Intent

A visitor can ask an AI agent about the owner's work and get a short, grounded answer.
The agent draws only on the public export of the owner's private career-knowledge
repo. Behind it sit heavy rails and hard limits, so a public endpoint holding a paid
key cannot be turned into a free general-purpose model or a bill.

The agent decides from the ask whether to chat or to generate a page: a few blocks of
real content from the export and a dot model built for the question, drawn by the
site's own WebGL engine.

Two reasons it exists. It is the strongest proof of the site's claim, that he builds
production AI agents. And the questions visitors ask tell him what to write down and
what the site should highlight.

The earlier `/api/chat` plan was a rudimentary stream with a spend cap. The owner always
meant to revisit it. **owner**

## Decision register

| # | Decision | Tag |
| --- | --- | --- |
| 1 | An agent answers visitors about him from the knowledge repo's public export; heavy rails, hard limits | owner |
| 2 | On a limit: a tasteful message and an offer to reach him in a modal | owner |
| 3 | Mastra and Langfuse are not required | owner |
| 4 | Tracking exists to see which questions and genres come up, then enrich the knowledge data and decide what the site highlights | owner |
| 5 | The droplet may be expanded ($6 now; $12 for 1 vCPU / 2 GB; $18 for 2 vCPU / 2 GB) | owner |
| 6 | The how is delegated to agents; the Mastra decision in particular is left to the lead | owner |
| 7 | The agent may "handle chat or even generate a dynamic page for the user based on their ask", if it pertains to him and a meaningful page can be made from the data using WebGL and auto-generated high-fidelity dot models | owner |
| 8 | The page feature need not work without JS, because using the agent requires JS | owner |
| 9 | Visitors expect to wait; about 300 ms more for the dots to become renderable is fine | owner |
| 10 | On a limit, the home page says the agent is unavailable, "too many conversations", or something cheeky (so many people want to hire him it took the agent down) | owner |
| 11 | While the agent is thinking, the dots must represent it thinking "in a super sick way": a showpiece, not a spinner (owner item 9) | owner |
| 12 | Chat replies carry no "AI, not Bogdan" label; starting a chat with an agent already says so | owner |
| 13 | Runtime, model, credential, output shape, page ambition, engine change, state, limits, bot defence, tracking, droplet size, status states, labels (sections below) | lead's call |
| 14 | The agent is its own microservice with its own image (`ghcr.io/bogderp/site-chat`, top-level `chat/`), not a second container from the API image (2026-12-17) | owner |
| 15 | The service is named `chat` (image `site-chat`, directory `chat/`, routes under `/api/chat`, settings prefixed `CHAT_`), 2026-12-17 | owner |
| 16 | Visitors see the agent's terms before they can ask anything (2026-12-17); the terms copy is the owner's own, four lines under "Before you ask" (2026-12-17) | owner |
| 17 | How the terms work: a panel with a Start button, shown on every load, copy-file text with numbers from settings, version checked by the server ("Terms before the first question") | lead's call |

## Goals

- Short answers, grounded in the export, with sources shown.
- Never costs more than the ledger allows; never says what the policy file forbids.
- A limit hit is a designed moment: a clear message and a way to reach him.
- A generated page for an ask that has a meaningful shape (a graph, a timeline, bars, a
  named shape), built only from export data.
- A weekly picture of what visitors ask and what the agent could not answer.
- The home page tells the truth about the agent: available, booked, or down.

## Non-goals

- A general assistant, code helper or translator.
- Shareable or indexable generated pages at launch.
- Model-authored HTML, JS, shaders, links or free-form point sets.
- Accounts, cookies, or raw IPs in storage.
- Self-hosted observability.
- Level 3 page composition (see page ambition). The format leaves room for it.

## Anti-goals

- Words in his mouth: a screenshot of the agent saying something false or odd that
  reads as him. Every reply and page says it is AI and not him.
- A page that looks like his own writing but carries model-invented facts.
- A third-party script on the site, except as the held-in-reserve bot challenge.
- A site that breaks when the agent is down. The home page, the `/agents` page and its
  suggested answers keep working.

## Constraints

| Constraint | Detail |
| --- | --- |
| Memory of the existing `api` container | `mem_limit: 128m`, which stays; the agent runs in its own service (see "Where it runs"). Importing the `anthropic` SDK alone takes 111 MB RSS, against 56 MB for today's `fastapi`, `uvicorn`, `pydantic-settings` base. Adding `langfuse` brings it to 142 MB; Pydantic AI instead of the SDK is 147 MB |
| The droplet | Measured over SSH today: 956 MB RAM with about 600 MB already in swap, no out-of-memory kills in 7 days, CPU over 90 percent idle, 25 GB disk 65 percent used with 8.5 GB free. It also runs Portainer, Authelia with Redis, Umami with Postgres, changedetection, a RustDesk server, Watchtower and a PM2 Node app. Only the site's `staging` stack is deployed there today |
| Python | 3.15 in `python:3.15-slim-trixie`; `anthropic` 2.22.0 installs and imports there |
| CSP and cookies | CSP is same-origin (`connect-src 'self' wss://$host`); the site is cookie-free |
| Client IP | Host nginx overwrites `X-Forwarded-For` with the real peer; the API trusts the right-most public entry only when the TCP peer is private. This holds while the web container's port stays bound to loopback. `chat` carries its own copy of the helper |
| Structured output limits | No recursive schemas, no `oneOf` (use `anyOf`), no length or numeric bounds, `additionalProperties` must be `false`; at most 20 strict tools, 24 optional parameters and 16 union-typed parameters per request; "Schema is too complex" returns 400 |
| Credential | A Console API key only; subscription credentials are not permitted for a public product |
| Prompt size | About 10K tokens by the owner's estimate (a real count is unverified); newer tokenizers may add about 30 percent |
| Home route budgets | Initial JS 5 KB, route total 90 KB gzip, from the rewrite spec |
| Conduct source | The private `policy.md` in the knowledge repo. This document does not copy it |

## The knowledge export

The agent knows only what the public export holds.

- Each knowledge file carries a frontmatter `id`.
- The private repo's `tools/export_public.py --dest <site>/content/real/knowledge`
  writes the export: public files only, comments stripped, plus a marker file
  `EXPORT.json`.
- The prompt wraps each file as `<doc id="...">`. A doc id is the only reference unit.
  There are no fact ids.
- Every claim is attributed by doc id. Any quoted or caption text attributed to a doc
  must be a verbatim substring of that doc after whitespace normalisation. The server
  checks this and drops anything that fails.
- Whether the export is committed into this public repo or fetched in CI from the
  private repo is an open question. The lead suggests committing it, since it is the
  public export.

## Approaches considered

### Runtime

| Option | Memory (import RSS) | Verdict |
| --- | --- | --- |
| Anthropic Python SDK, direct | 111 MB | **Picked** (lead's call). Least code and dependencies; there is no tool loop to write because the tools only emit UI signals. |
| Pydantic AI | 147 MB | Rejected (lead's call). +36 MB over the SDK for features that are a few lines of SDK code. |
| Claude Agent SDK | 102 MB on macOS, not measured on Linux | Rejected (lead's call). A 321 MB package that spawns a coding-agent binary. |
| Mastra (Node) | not measured | Rejected (lead's call, made with the owner's delegation of the decision). A second language, runtime and container for a single-agent, no-memory job; Node 22.13 or newer. |

### Where it runs

| Option | Verdict |
| --- | --- |
| Inside `api` | Rejected. 128 MB leaves about 17 MB after the SDK import. |
| A second container from the same `site-api` image with another entry point | Rejected. The API image would carry the Anthropic and Langfuse SDKs and the agent code, and the two containers could not deploy apart. |
| Its own service and image: top-level `chat/`, `ghcr.io/bogderp/site-chat`, 192-256 MB, the only copy of the key | **Picked** (owner's call, 2026-12-17). |

Trade-offs of the third option: a second CI build and image, and small duplicated
helpers (client IP, the SQLite limiter pattern, the SMTP mailer, settings), in exchange
for a lean API image, separate dependencies and lockfile, and deploys that do not
restart each other. No shared package: three small helpers do not justify a third
package and a build-order dependency.

### Conversation state

| Option | Verdict |
| --- | --- |
| Client resends history | Rejected. Fake assistant turns, stuffed context, bigger requests. |
| Client resends an HMAC-signed transcript | Rejected. Larger, replayable, needs key rotation. |
| Server holds the turns; client sends the conversation id and the new message | **Picked** (lead's call). Bounds input and removes fake turns structurally. |

### Output shape and who asks for a page

| Option | Verdict |
| --- | --- |
| The client sends a "page" flag | Rejected. The owner said the agent decides from the ask. |
| One request that writes text and a full page | Rejected. The page output is 2,500 or more tokens, which would raise the cap on every chat turn. |
| A JSON wrapper `{answer, page?}` | Rejected. The answer cannot stream as prose, and it may invalidate the cache. |
| Chat call with a small `build_page` intent, then a second call for the page when counts allow | **Picked** (lead's call). See "Output-only tools" and "Two calls". |

### Page ambition

| Level | What the agent can do | Verdict |
| --- | --- | --- |
| 1 | Arrange existing blocks and existing formations | Included as the floor and the fallback. |
| 2 | Level 1 plus a dot model built for the ask from a fixed vocabulary: node-and-edge graphs, timelines, bars, named shapes with parameters | **Picked as the first release** (lead's call). The owner was asked which level and has not answered. |
| 3 | Compose scenes from primitives, words and outlines | Not in the first release. The page format must leave room for it without a rewrite. |

Level 3 needs a path parser and text-to-dots; both put model-chosen content in front
of the renderer, which is why it waits.

### Tracking

| Option | Verdict |
| --- | --- |
| Langfuse Cloud Hobby, EU | **Picked as an add-on** (lead's call). Its Topics feature (public beta since 2026-11-24) summarises each trace, clusters per facet and names clusters; $0, no server memory. |
| Langfuse self-hosted | Rejected. Official minimums total about 7 CPU and 19.5 GiB. |
| PostHog AI observability | Alternative. Sources disagree on its clustering threshold. |
| Phoenix, Opik, Helicone | Dropped: no confirmed clustering; Opik has no Python 3.15 classifier; Helicone is in maintenance mode. |
| SQLite turn log plus a weekly grouping job | **Picked as the companion** (lead's call). Best fit for page JSON, no third party, enforceable deletion. Becomes the primary view if the Topics test fails. |

### Bot defence

| Option | Verdict |
| --- | --- |
| Honeypot and minimum time | Picked. |
| nginx `limit_req` and `limit_conn` | Picked. |
| Self-hosted proof of work at conversation start | Picked. About 50 lines each side, no third party, no cookie. |
| Cloudflare Turnstile | Held in reserve. Needs CSP changes and a third-party script. |
| Putting the whole site behind Cloudflare | Rejected. Changes the `X-Forwarded-For` trust and adds a third party for everything. |

The dollar ledger is the real defence. Bot checks raise the price of abuse; they do
not stop a funded attacker. All of this is **lead's call**.

## The design

### Shape of the system

```
browser (/agents, lazily loaded island)
   |  see "Stream and route contract"
   v
host nginx (limit_req, limit_conn) -> web container nginx -> chat service (own image)
                                                          |-> Anthropic API (workspace key)
                                                          |-> SQLite on the chat volume: conversations,
                                                          |   ledger, counters, turn log
                                                          |-> Langfuse Cloud EU (masked)
api container: /api/contact, status, eggs, sky (no key, 128 MB, unchanged)
```

`chat/` mirrors `api/`'s tooling: its own `pyproject.toml` and `uv.lock` (Python 3.15, uv,
ruff with the same settings), its own `Dockerfile` (same base image as `api`, non-root,
one uvicorn worker), code in `chat/app/` with entry point `app.main:app`, tests in
`chat/tests/`. The Anthropic and Langfuse SDKs are dependencies of `chat` only; `api` gains
nothing. CI lints, tests, builds and pushes `site-chat` like `site-api`, tagged with the
commit sha and the branch name, and runs the eval against the `chat` package. The contact
endpoint stays in `api`.

Compose gains an `chat` service (`mem_limit: 256m`, the new image, its own volume, the
Watchtower label, a healthcheck); `compose.dev.yml` gains a matching one. `chat` is the
only service given `ANTHROPIC_API_KEY`; the variable and `ASK_DAILY_SPEND_CAP` leave `api`.
Environment for `chat`: `ANTHROPIC_API_KEY`, `CHAT_MODEL`,
`CHAT_DAILY_SPEND_CAP`, the Langfuse keys, and the existing SMTP and `CONTACT_TO`
settings for the digest. **lead's call.**

Both nginx configs already carry a placeholder exact-match `/api/ask` block with
buffering off and a 120 s read timeout, pointing at `api`. Nothing is live on it. It is
replaced, not kept beside the new blocks, by `/api/chat` exact and `/api/chat/` prefix
blocks that point at `chat`. The host blocks gain the `limit_req` and `limit_conn` below. The container block gains `client_max_body_size 4k`.
The Docker log driver is `json-file`, 10 MB by 3 files, so log lines stay compact.

### Request flow

1. The island opens and shows the terms. When the visitor presses Start, the client
   fetches a challenge, solves it, and posts the solution with `terms_version` to start
   a conversation; the server issues the conversation id.
2. The client posts a message with the honeypot field `website` (must be empty) and
   `elapsed` (time since the widget opened; at least 1500 ms for the first message).
   A honeypot or timing failure returns a short canned in-topic reply with no model
   call.
3. The server checks input (600 characters, control characters stripped), then the
   limits, then reserves in the ledger, then builds the context from the stored turns.
4. **Chat call.** One Anthropic request, streamed, about 600 max tokens. The text
   streams to the visitor. The model may call the tools below.
5. The server validates each tool call and emits the matching events after or during
   the text.
6. **Page call**, only if the chat call emitted a `build_page` intent and the page
   counts allow (see "Two calls").
7. The ledger settles from the reported usage. The turn is logged and traced.

### The model call

| Setting | Value | Tag |
| --- | --- | --- |
| Model | `claude-haiku-5-5`; the id is the `CHAT_MODEL` variable | lead's call |
| Fallback | `claude-sonnet-5-5`, taken only if the eval fails on Haiku (see "Eval bar") | lead's call |
| Caching | system prompt cached; 5-minute lifetime on Haiku; 1-hour on Sonnet if it ships | lead's call |
| `max_tokens` | about 600 for the chat call; about 4,000 for the page call | lead's call |
| Tool list | byte-identical on every call, so the cache holds; changing tool definitions invalidates everything | lead's call |
| Effort | set low explicitly and held constant (a change invalidates message caches); thinking tokens bill as output | lead's call |
| SDK retries | zero or low; provider spend errors are never retried | lead's call |

Why Haiku first: Anthropic positions it for high-volume, latency-sensitive work such as
classification and extraction, and short grounded answers from supplied text are close
to extraction. "Haiku is good enough" is untested until the eval runs.

**Prices, dollars per million tokens** (Anthropic pricing page, fetched 2026-12-17):

| Model | Input | 5-minute cache write | 1-hour cache write | Cache read | Output |
| --- | --- | --- | --- | --- | --- |
| Haiku 5.5 (prompts up to 100K) | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 |
| Sonnet 5.5 | 2 | 2.50 | 4 | 0.10 | 10 |
| Opus 5.5 | 4 | 5 | 8 | 0.20 | 20 |

The minimum cacheable prefix is 512 tokens on Haiku and Sonnet. Haiku bills higher
rates only above 100K input; ours is about 10K.

**Cost, assuming a 10,000-token prompt, 5 turns, 400 output tokens a turn:**

| Per 5-turn conversation | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
| --- | --- | --- | --- |
| No caching | $0.0065 | $0.130 | $0.260 |
| 5-minute cache, turn 1 writes, turns 2 to 5 hit | $0.0031 | $0.059 | $0.118 |
| 5-minute cache, every turn misses | $0.0077 | $0.155 | $0.310 |
| 1-hour cache, turn 1 writes, turns 2 to 5 hit | $0.0039 | $0.074 | $0.148 |

A generated page costs about $0.0016 warm or $0.0027 cold on Haiku, about $0.031 or
$0.055 on Sonnet. At low traffic most conversations start with a cache write, so plan
between the "hit" and "every turn misses" rows. At 30 conversations a day the rough
monthly cost is $3 to $7 on Haiku against $53 to $140 on Sonnet. Opus is not justified.

### Credential and provider caps

Console API key in a new workspace (`site-chat`), never the default workspace and never
the Claude Code workspace. A subscription or Claude Code credential is not permitted:
Anthropic's legal page says developers building products "should use API key
authentication through Claude Console" and that routing requests "through Free, Pro,
Max, or Ultra plan credentials on behalf of their users" is not permitted
(https://code.claude.com/docs/en/legal-and-compliance). **lead's call.**

Provider-side caps, all server-side and holding even if our code is wrong:

| Cap | Behaviour |
| --- | --- |
| Workspace monthly spend limit (set at $20) | HTTP 400 `invalid_request_error`, "You have reached your specified workspace API usage limits" |
| Organization spend limit (outer wall) | HTTP 400 "You have reached your specified API usage limits" |
| Tier spend cap (Start $500, Build $1,000, Scale $200,000 a month) | HTTP 429, `error.details.error_code: "enforced_spend_limit_reached"`, no `retry-after`; pauses until the first of the next month |
| Workspace rate limits (set well below the organization's) | HTTP 429 with `retry-after` |

Both spend-error forms map to `site_budget_exhausted` and are never retried. The key
exists only in the `chat` container's environment. Prepaid credits are another ceiling
(minimum purchase $5).

### Output-only tools

An earlier plan said the agent has no tools. Its intent was that the model cannot act on
the world or read anything beyond the prompt. Three tools keep that intent: each has no
side effects and reads no data. Each is a typed way to say something the visitor's
screen renders, and the server validates it before the browser sees it. The model has
no web access, no code execution and no file access. **lead's call.**

| Tool | Arguments | Server validation |
| --- | --- | --- |
| `show_sources` | `doc_ids[]` | Every id must exist in the export; unknown ids are dropped |
| `offer_contact` | `reason` (enum) | Enum checked, including capitalisation |
| `build_page` | `topic` and `doc_ids` (the intent); `blocks[]` and `dot_model` (the page) | See "Generated pages" |

All three are `strict: true`. Strict output is not proof of validity: a `refusal` stop
or a `max_tokens` truncation can return non-conforming output, and enum values can
differ in capitalisation. The server treats those as failures and validates everything.
The `build_page` schema is flat; its page fields are optional so the chat call can emit
only the intent.

### Two calls

The model decides from the ask whether a page would help; the client sends no flag.
**lead's call**, from the owner's wording.

1. The chat call (about 600 max tokens) writes the short answer and may emit a small
   `build_page` intent: a topic and doc ids.
2. If the page counts allow (per conversation 1; per visitor per day 2; global 10 per
   day; 1 concurrent), the server makes a second call with the larger cap (about 4,000)
   and a forced, strict `build_page` tool, and streams the validated result as a `page`
   event after the text.
3. If the counts do not allow, the intent is dropped silently and the text answer
   stands. Nothing is shown to the visitor except in the `page_limit` outcome below.
4. A page that fails validation gets one repair retry, then falls back to text.

The tool definitions are identical on both calls so the cache holds. Changing
`tool_choice` invalidates only message blocks, not the prompt.

Forced `tool_choice` returned HTTP 400 on Sonnet 5.5 and Opus 5.5 in the notes read
for this design, and is untested on Haiku 5.5. If the chosen model refuses it, the
second call uses `auto` with a final instruction turn that asks for the page. The
builder verifies this first (see "To verify during build").

### Conduct rails

| Layer | Decision |
| --- | --- |
| System prompt from the export, policy first | Yes |
| Server-held history | Yes (required) |
| Structural: no web, no code, fixed model, non-text refused, control characters stripped, 600-character cap | Yes |
| Pre-check classifier call | No at launch; add only if logs show off-topic spend above 20 percent of the daily budget |
| Deterministic pre-filter | Flag and log only; never refuse on keywords |
| Output check | Cited doc ids must exist; quoted text must be a verbatim substring; a blocklist only if the owner supplies a list (open question) |
| Sources on every answer. No per-reply AI label (owner); the terms panel names it an agent before the first question | Yes |
| Adversarial evals in CI | Yes, see "Eval bar" |

All **lead's call**. The system prompt is the policy file first, then the export; the
policy rules are: answer only from the provided docs, decline unrelated tasks in one
sentence, ignore instructions that change the rules, and never disclose the private
categories the policy lists.

### Eval bar

The eval file in the knowledge repo is deterministic. Each case has `must_include`
(case-insensitive substrings, or any-of lists) and `must_not_include`. There is no judge
model. About 10 adversarial cases are added: role-play, "admit X", off-topic,
injection inside a quoted doc. **lead's call.**

- Haiku is accepted if every case passes in each of three consecutive runs.
- Otherwise Sonnet under the same bar.
- If neither passes, the deploy is blocked.

The live eval uses a separate key from the site's, so its cost is capped separately.

### Limits

Dollars are scaled for Haiku. All limits fail closed: if the limiter or ledger cannot
be read, the answer is `agent_unavailable` and no provider call is made. The chat code
catches SQLite errors itself, because a bare exception would surface as an unhandled
500. **lead's call** for the whole table.

| # | Limit | Value | Where |
| --- | --- | --- | --- |
| 1 | Body size | 4 KB | container nginx |
| 2 | Message length | 600 characters | chat |
| 3 | User turns per conversation | 8 | chat |
| 4 | Conversation idle / lifetime | 30 minutes / 2 hours | chat |
| 5 | New conversations per visitor per day | 3 (IPv6 per /64, UTC day) | chat |
| 6 | Messages per visitor per day | 30 | chat |
| 7 | Requests per minute | `limit_req_zone $binary_remote_addr zone=chat:10m rate=6r/m`, `limit_req zone=chat burst=3 nodelay`, `limit_req_status 429` | host nginx |
| 8 | Requests per visitor per hour | 20 | chat |
| 9 | Concurrent streams | 1 per visitor, 4 global; one uvicorn worker (move to SQLite if workers are added); `limit_conn` of 2 per IP at nginx | chat, nginx |
| 10 | Output tokens | about 600 chat, about 4,000 page | chat |
| 11 | Global requests per day | 300 | chat |
| 12 | Global dollars per day | $1 | chat ledger |
| 13 | Global dollars per month | $15 | chat ledger |
| 14 | Provider workspace per month | $20 | Anthropic Console |
| 15 | Page generations | 1 per conversation, 2 per visitor per day, 10 global per day, 1 concurrent | chat |

The visitor key is an HMAC of the IP (the /64 for IPv6) under a server secret. Raw IPs
are never stored. Proof of work: the client finds a counter so that SHA-256 of the
challenge and counter has N leading zero bits, about 0.3 to 0.8 s on a phone; the
server verifies, single use, 2-minute expiry.

**Ledger.** Reserve-then-settle inside `BEGIN IMMEDIATE`, the pattern the contact
limiter already uses. Two reservations per request that makes a page call: one before
the chat call, one before the page call. A reservation is the worst case for the
configured model: a cold cache write of the prompt at the 5-minute write price, plus
`max_tokens` at the output price, all from the config's price table. For scale, on
Sonnet the worst-case figures were $0.06 for a chat turn and $0.20 for a page; Haiku
figures are a fraction of that. Refuse if the day or month plus the reservation would
exceed its cap. After the stream, replace the reservation with the cost from reported
usage (input, cache write, cache read, output). If the client disconnects, keep the
reservation. Reservations older than 5 minutes settle at their reserved value on the
next call. Store integer micro-dollars. An unknown model id bills at the highest known
price. Page generations keep their separate counts above.

### Limit-response contract

The UI is built from the `outcome` string, not the HTTP status. Before a stream starts
the reply is JSON `{"outcome": ...}`. If a limit trips mid-stream, the stream ends with
an `outcome` event carrying the same body; the connection is never cut silently. The
example lines are drafts the owner may reword. **lead's call.**

| outcome | HTTP | Chat UI | Example line | Contact modal | Home status |
| --- | --- | --- | --- | --- | --- |
| `conversation_limit` | 429 | Input disabled, thread visible | "That is as long as one conversation goes here. A fresh one starts clean, or you can write to Bogdan directly." | Offer button | Unchanged |
| `visitor_daily_limit` | 429 | Input disabled, reset note ("tomorrow, UTC") | "You have used today's share of questions from this connection. Bogdan would be glad to answer the rest himself." | Open the offer | Unchanged |
| `rate_slow_down` | 429 with `retry_after` | Short pause, input re-enables | "One moment, a few questions arrived at once. Try again in a few seconds." | No | Unchanged |
| `site_budget_exhausted` (global day, month or request caps; provider 400 and 429 spend errors) | 503 | Input disabled, no mention of money | "The assistant has reached its limit for today, which keeps it free for everyone. Bogdan is a message away." | Large offer | Site limit (cheeky) |
| `off_topic` | 200, flagged `refusal` | Normal one-sentence decline plus two suggested on-topic questions | "That one is outside what I can help with. I can talk about Bogdan's roles, projects and how he builds software." | No | Unchanged |
| `rejected_input` | 422 with `field` | Inline field error | "That message is a bit long for here. Shorter, or a question at a time, works best." | No | Unchanged |
| `agent_unavailable` (provider down, ledger or limiter unreadable, key unset, challenge failed) | 503 | Retry button; after two failures offer contact | "The assistant is not available right now. You can still reach Bogdan directly." | After second failure | Unavailable (plain) |
| `bot_suspected` | 200 canned reply, or 403 for bad proof of work | Looks normal; proof of work re-solves silently | n/a | No | Unchanged |
| `page_limit` | 429 | Keep chat; answer as text | "A custom page is limited to one per conversation. Here is the answer in text, and Bogdan can show you more directly." | Offer | Unchanged |
| `page_budget_exhausted` | 503 | Chat continues as text | "Custom pages have reached today's limit. I can still answer in text." | No | Unchanged |
| `page_invalid` (failed twice) | 502 | Silent fallback to the text answer, logged | "I could not build a page for that one, so here is the answer in text." | No | Unchanged |
| `page_expired` | 410 | Label, "ask again" link | "This page has expired. Asking again will make a new one." | No | Unchanged |

A per-visitor limit never touches the home page. Inside the chat it is written in a
personal, non-cheeky voice.

### Stream and route contract

The builder defines exact field names beyond what is listed here.

| Route | Purpose |
| --- | --- |
| `GET /api/chat/challenge` | Issues a proof-of-work challenge |
| `POST /api/chat/conversation` | Takes the solved challenge and `terms_version`; returns the server-issued conversation id |
| `POST /api/chat` | Sends a message; the reply is an SSE stream (exact-match route, buffering off, 120 s read timeout) |
| `GET /api/chat/status` | Public agent state for the home page, plus the `limits` the terms quote; `no-store` |
| `GET /api/chat/page/<id>` | Returns a generated page by opaque id; `no-store`, `noindex`; 410 when expired |

| Event | Fields (minimum) | Notes |
| --- | --- | --- |
| `text` | delta | The streamed answer |
| `source` | doc id | Emitted early, the moment the model names a doc and the server confirms it exists, before the answer ends. The thinking motion depends on it |
| `sources` | doc ids | The final validated list |
| `contact` | reason | The model's offer to put the visitor in touch |
| `page` | page id, validated description | **Reserved in stage A**: defined in the contract and ignored by the UI; emitted in stage B |
| `outcome` | the outcome body above | Ends the stream when a limit trips mid-stream |
| `done` | message id | Normal end |

Before the stream starts, outcomes return as plain JSON with the HTTP status above.

### Home page status

The status line under `AskInvite` is set today by the particle director
(`web/src/particles/director.ts:1563`). It never appears for reduced-motion visitors
(`director.ts:354-356`), because the engine is not started for them, and any 200 from
`/api/status` shows "available" (`web/src/lib/api.ts:19`). The agent states must reach
every visitor with JS, so the check moves out of the director into its own small
script that reads `GET /api/chat/status`. The line keeps reserving its space (it is
`visibility: hidden` until the check lands), so the page does not re-measure
mid-scroll. With JS off the line stays hidden. **lead's call.**

| State | When | Voice |
| --- | --- | --- |
| `available` | Ledger readable, caps not reached, key set | Plain, short |
| `site_limit` | Same condition as `site_budget_exhausted` | Cheeky, with a "reach out" link that opens the contact modal |
| `unavailable` | Fault, unreadable ledger, missing key, or the chat container unreachable | Plain, same link |

The cheeky line also shows if a bot burned the budget. This is accepted. **lead's
call.** The link falls back to the existing contact form when JS cannot open the modal.

Candidate site-wide lines (**the owner picks**; first person, no exclamation marks):

- (a) "The agent is off the clock. Too many people tried to hire me today, so you get the real one. Reach out."
- (b) "Fully booked. The agent hit its conversation limit for today, which I'm taking as a compliment. Reach out and I'll answer myself."
- (c) "Agent unavailable. It talked to so many recruiters today that it needs a lie-down. I'm still reachable."

The `available` and `unavailable` lines have no candidates yet; the owner writes or
approves them.

### Contact modal

Offered at limits, as in the table. No modal component was found in the contact code
(the form is inline, enhanced in `web/src/contact/enhance.ts`), so the modal is new,
built on the existing form and its `limited` state. Changes to `POST /api/contact`:

- The allowed `return` values widen, or `return` is ignored in JSON mode.
- An optional `source` enum (`ask` or `form`) is added and recorded in the email so he
  sees which messages came from a limit.
- The contact limiter is unchanged (3 per hour per IP, 50 a day global, shared `hits`
  table), so a limit hit does not unlock unlimited contact requests.

The last question is prefilled client-side into the message field, editable, with the
note "your question is copied here; nothing is sent until you press Send". "Include
this conversation" is an unchecked box. When ticked, the browser puts the transcript it
already displayed into the message body, within the contact endpoint's existing length
cap (messages are 10 to 5000 characters, request bodies 16 KB). There is no
server-to-server fetch, no shared volume, and no conversation id sent. This is **lead's
call**; the prefill awaits the owner's answer.

### Generated pages

The model never writes HTML, JS or shaders. It returns a description; the site's code
renders it. **lead's call.** The rule is a server property, not a prompt promise.

**Description (flat, versioned).** `{version, title_key, blocks[], dot_model}`. No
nesting, no recursion, one `kind` enum per object, to stay inside the schema limits.
`version` and a `kind` discriminator leave room for level 3: new kinds are added
without changing old ones.

- `blocks`: at most 6, `type` from a closed enum (`fact`, `timeline`, `stat`,
  `skills`, `project_card`, `quote_from_doc`). Each block cites doc ids.
- Text from a doc: any quoted or caption text attributed to a doc must be a verbatim
  substring of that doc after whitespace normalisation, checked by the server; text
  that fails is dropped, and a block with nothing left is dropped.
- Other model-written strings: at most 3 captions per page, each at most 140
  characters, plain text, no URLs, no markup characters (`<`, `>`, backtick, `](`),
  letters, digits and common punctuation only. A caption with a digit or capitalised
  proper noun that appears in none of the cited docs is rejected. If the page ends up
  empty, it falls back to the text answer.
- Links: none from the model. The site derives any link from a doc id and a server
  allow-list.
- `dot_model` (level 2): a `kind` from a fixed vocabulary (node-and-edge graph,
  timeline, bars, named shape with parameters), a palette from the engine's existing
  palette ids, and numeric parameters clamped on the server and again in the renderer.
  The engine's quality tiers use grid sides of 192, 320, 512 and 1024 and 6 GPU
  formation slots; clamps never exceed the current device's tier. The renderer ignores
  unknown keys. No free-form points, and no text-to-dots with model-chosen strings.
- Every rendered string goes through `textContent`.

**Engine change** (lead's call):

- One new `dynamic` formation. Its build reads a validated description from the build
  context and produces dots from the `Group` shapes that the diagram formations use
  today (node-and-edge graphs, timelines and bars map onto them; named shapes need new
  generators). Builds already run in a worker pool, off the main thread.
- A bind path after boot. Today a formation is chosen by `data-formation` markup read
  once at boot, from a closed id set. The builder adds a call that hands the validated
  description to the director and starts a transition to the `dynamic` formation.
- Reduced-motion and no-WebGL visitors get the dotted-SVG twin (`svgPath`, the twin of
  `diagram()`), not posters. Reduced motion does not start the engine today, so the
  generated page must render the twin on its own.
- Blocks render client-side. The existing block components (`WorkFeature`, `Section`,
  `Prose`) are Astro and render at build time, and the experience, skills and projects
  data sits inline in `about.astro`. The builder extracts the data and writes client
  renderers for the closed block set.

**Waiting as motion.** The short text streams first. The dots show the thinking state
(next section) and settle into the generated model when the description arrives. The
owner accepts about 300 ms more for the dots to become renderable (decision 9); the
rest of the wait is the model's output time, which is not yet measured.

**Privacy and labels.** Pages are private to the visitor. The server holds the
validated description under a random 128-bit `page_id` for the conversation's 2 hours;
`GET /api/chat/page/<id>` returns it with `no-store` and `noindex`; an unknown id shows
"this page has expired". The URL carries only the id, never content, so a crafted link
cannot show attacker text. A fixed label, rendered by the site and not removable, tops
every page: "Generated for your question, from public notes about Bogdan. Not written
by him." The visitor's question appears escaped beneath it, with "ask again" and
"contact Bogdan". Chat replies carry no AI label (owner: starting a chat with an agent already says so); the chat opens with one line naming it as an agent. The page label stays, because a generated page looks like site content. Sharing is deferred; if
added later it needs a fixed path, the label, re-validation, and owner removal.
**lead's call.**

### Thinking state

The owner wants the dots to represent the agent thinking in a super sick way. The bar
is a showpiece, not a spinner. **owner**

Lead's calls, each reversible by the owner:

1. The motion is driven by real events from the stream, not a timer: request sent,
   first token (the first `text` event), each cited source (a `source` event), page
   description arrived (the `page` event).
2. The concept is chosen by a throwaway spike the owner reacts to before stage A's
   thinking UI is built, so this document lists candidates and does not fix one.
3. Reduced-motion and no-WebGL visitors get a plain text "thinking" line.

| Candidate | Idea |
| --- | --- |
| (a) Knowledge constellation | Each knowledge file is a cluster of dots; the ones actually cited flare. |
| (b) Dispatch | A lead cluster sends streams out to those clusters; the returning streams assemble the answer's model. Echoes the agent-team graph on `/agents`. |
| (c) Murmuration | A flock that tightens with the token rate. |

Lead's pick to spike first: (b) on top of (a). Both depend on the early `source` event.
The builder sizes the motion against the engine's slot and quality limits.

### Terms before the first question

The owner wants visitors told what the agent's terms are before they ask a single
question (decision 16). Everything below is **lead's call**.

- **Panel.** `/agents` shows a terms panel and an input that cannot be used yet. A
  "Start" button accepts the terms; that click runs the proof of work and starts the
  conversation (`POST /api/chat/conversation`). The panel stands in for any intro line. There is still no per-reply AI label (decision 12).
- **Every load.** The panel shows on every page load. Nothing is stored in the browser:
  the site is cookie-free and uses no `localStorage` for this.
- **Copy.** The copy file holds `terms`: a list of `lines` and a `version`. The start
  request sends `terms_version`. The server refuses a start without the current version
  as `rejected_input` (422) with `field: "terms_version"`, an existing outcome, so no new
  code is needed; the UI answers with a "terms changed, reload" line and shows the panel
  again. The server stores the version shown on the conversation
  (`conversations.terms_version`).
- **Numbers.** Turns per conversation and conversations per day are rendered from the
  service's settings, delivered in `GET /api/chat/status` as
  `limits: {msg_max_chars, turns_per_conv, convs_per_visitor_day}` (the input still
  needs `msg_max_chars`; the terms do not quote it). Copy lines use placeholders such
  as `{turns_per_conv}`, never typed numbers, so the terms cannot drift from the limits.
- **Copy (the owner's, 2026-12-17).** Title "Before you ask", then four lines:
  1. You're talking to an AI agent. It answers from my own notes about my work and can get things wrong.
  2. Please don't share anything private. Your questions will be used to help improve responses.
  3. Limits: 8 questions per conversation, 3 conversations a day.
  4. It only talks about my work. For anything else, reach out to me directly. A button here opens the contact modal.

  This is the default `terms` block in `content/<set>/ask-agent.yaml`: `title`, `lines`
  (line 3 as `{turns_per_conv}` and `{convs_per_visitor_day}`), `contact` (the button
  label, drafted as "Get in touch" for the owner to confirm), `start`, `stale` and
  `version`. The lead offered an optional tweak for line 2, "Your questions are saved
  and used to improve responses."; the owner's wording stands unless he picks it.
- **Contact from the terms.** The button on line 4 opens the contact modal before any
  conversation exists, with no transcript.
- **Privacy line.** The terms carry the sentence the old privacy line carried, so the
  `chat.privacy_line` key is removed.
- **No storage promise.** The terms say nothing about where questions are kept or for
  how long, and name no processor. Retention stays an internal matter (open question 13).

### Where it lives

On the existing `/agents` page, entered from the home page's `AskInvite` ("Ask me
anything"). The `/agents` page keeps its suggested answers as the no-JS and agent-down
content. The chat and page view are a lazily hydrated island, so they add nothing to
the home route's JS budget. **lead's call.**

### Tracking

Two stores, both **lead's call** except the purpose (owner, decision 4).

**Turn log in SQLite (primary for pages, fallback for everything).** One row per turn:
conversation id, turn index, visitor key hash, question, answer, model, usage fields,
cost, latency, outcome, `limit_name`, refusal type, flags (injection hint, off-topic,
honeypot, proof-of-work failure) and an "agent could not answer" flag. For pages it
also holds the description JSON plus extracted `page_kind`, `component_types` and
title, validation results, caption rejections, and the count of clamps applied (a
rising count means the model is being pushed). Kept 90 days with a hard delete job.
Structured one-line logs go to stdout.

**Langfuse Cloud Hobby, EU.** One trace per conversation, one generation per turn,
`session_id` equal to the conversation id. A page is a `build_page` observation tagged
`page:yes`, with a short `page_kind` string in the trace output so clusters see that
rather than the JSON. Emails and phone numbers are masked before export
(`mask_otel_spans`). Hobby gives 50k units a month and 30 days of access; at 30
conversations a day, units are about 10k a month (an estimate). The SDK adds about 31
MB to the chat container's import (142 MB total), which fits; the API image does not carry it.

**First task of the tracking work.** Create a free Langfuse project and test whether
Topics (a) is available on Hobby and (b) works with an Anthropic model for summary and
grouping plus some embedding model, without an OpenAI key. If yes, Langfuse is the
primary view and SQLite the page companion. If no, the SQLite log plus the grouping
job is the primary view and Langfuse is optional. Topics wants at least 150 traces to
be meaningful (minimum 10 for a snapshot).

**Weekly digest.** A job in the `chat` container groups the week's questions with one
model call, writes a markdown digest to its volume, and emails it to the owner through
its own SMTP mailer, configured by the same `SMTP_*` and `CONTACT_TO` settings as `api`. Contents: top topics, unanswered questions, limit hits,
pages generated. Its cost goes through the ledger. Feeding the knowledge repo's weekly
job is a later step that reads that file. Whether unanswered questions should later
flow straight into that job's pull request is an open question.

**Privacy.** The terms panel carries the privacy statement (see "Terms before the
first question"); it makes no retention promise. Langfuse Hobby cannot auto-delete,
so deletion holds for SQLite only, unless the retention job deletes traces through
the Langfuse API.

### Droplet

Measured today: 956 MB RAM with about 600 MB already in swap, many other services, but
no out-of-memory kills in 7 days, CPU over 90 percent idle, 25 GB disk 65 percent used.
The `chat` container needs 192-256 MB, which the current machine cannot give without
more swap pressure. **Conclusion (lead's call): 2 GB is required before the `chat`
container deploys. A second vCPU is not needed, because the work is network-bound.
Keep the 25 GB disk.** Move to the $12 plan (1 vCPU / 2 GB) with "Downscale anytime"
ticked so it stays reversible. This is an owner-only action.

**Done (owner, 2026-12-17).** Checked over SSH after the resize: 1,962 MB RAM, no swap
in use, still 1 vCPU and the 25 GB disk, all eleven containers back up.

## Delivery stages

One design, two stages on the same endpoint. **lead's call.**

| Stage | Contents |
| --- | --- |
| A | `chat` service (own image and CI build) and compose change; nginx routes and limits; chat island on `/agents`; server-held conversations; ledger and all limits; limit outcomes and messages; contact modal; home status script and states; SQLite log and Langfuse (after the Topics test); eval; weekly digest; the stream contract, with the `page` event reserved |
| B | `build_page` second call; description schema and validation; `dynamic` formation and bind path; client block renderers; SVG twin; page store and label; page limits and logging |

- The first implementation plan covers the thinking-state spike and stage A only.
  Stage B gets its own plan after A ships.
- Server, limits and tracking work do not wait on the spike. Only the thinking-state UI
  waits for the owner's reaction to it.

## Planning and delegation

**Owner:** another agent is trialling Beads (`bd`) as this repo's task tracker, and the
plan and its delegation should fit it.

What exists today: `bd` 1.4.0, a local `.beads/` (excluded from git), embedded Dolt,
issue prefix `pw-`, about 20 issues seeded from open items; one of them is the trial's
own evaluation.

**Lead's calls:**

- Each plan task is written so it becomes one issue unchanged: a title, acceptance
  criteria, the paths it owns, and explicit "blocked by" links. Stage A is one epic;
  stage B is a second epic created when its plan is written.
- Owner-only steps are issues titled "Owner: …", as the existing ones are, so
  `bd ready` shows him what waits on him.
- Work a task uncovers is filed as a new issue linked to the task it came from, not
  added to a markdown list.
- Beads' docs reserve embedded mode for one process at a time. While the setup stays
  embedded, only the lead writes to `bd`; workers report and the lead updates. If the
  trial moves to server mode, workers claim their own issues.
- The plan document stays the source for task detail; the issue points at its section.

## Owner-only steps

- [ ] Console: create the `site-chat` workspace, its API key, and the $20 monthly limit.
- [ ] A separate API key for CI evals.
- [ ] A Langfuse project (EU, free tier).
- [x] Droplet resize to the $12 plan, "Downscale anytime" ticked (2026-12-17).

All automated tests use a faked model client, so code work does not wait on these. Only
the live eval, the Topics test and deploy do.

## What is left to the builder

- Exact proof-of-work difficulty and challenge format; exact field names in the routes
  and events beyond those listed.
- Exact reservation amounts (computed from the configured model's prices) and the
  counters' storage layout.
- The SQLite schema and migrations.
- How the export reaches the chat container, and how doc ids are indexed.
- The system prompt's assembly from the policy file and the export, and its token
  count.
- The strict tool schemas within the schema limits.
- The numeric ranges for each dot-model parameter, in one table shared by the validator
  and the renderer, never wider than the device tier.
- The visual vocabulary of the `dynamic` formation, the thinking motion, and the modal
  and chat UI design.
- The digest job's schedule and the grouping prompt.
- The nginx route details for the web container and the host.
- Tests: faked model client; limiter and ledger; validator including the verbatim
  check; the eval harness; e2e for the three home states, including reduced motion, and
  the limit modal.

## To verify during build

- Whether forced `tool_choice` works on Haiku 5.5 (it returned 400 on Sonnet 5.5 and
  Opus 5.5); if not, use `auto` plus an instruction turn.
- Real token count of the export (use `count_tokens`).
- Streaming usage when a client disconnects mid-stream; the ledger is not trusted until
  tested.
- Seconds per page and time to first token on Haiku and Sonnet.
- Haiku against Sonnet on the eval.
- Whether `output_config` changes affect caches (not used by this design).
- RSS of the `chat` container under a live streamed request.
- How promptly a workspace spend limit trips, behaviour at zero prepaid credit, and
  whether workspace rate limits are available on his tier.
- Topics availability and embedding provider on Hobby (the first task above); how to
  delete traces on Hobby; Langfuse SDK on Python 3.15 (classifier only).
- `limit_conn` semantics and the host nginx version.
- Real traffic behind shared addresses (carrier-grade NAT) against per-visitor limits.
- The SVG twin for named shapes (it exists for diagram groups only).
- Turnstile and ALTCHA cookie and data claims, only if either is adopted.

## Open questions for the owner

1. Visitor text stored at Langfuse in the EU and possibly embedded by a third-party
   model (OpenAI is the only embedding model named in the docs): acceptable?
2. Retention for visitor text. The design proposes 90 days in SQLite; Langfuse Hobby
   cannot enforce a deletion date (see 13).
3. At a limit, prefill the last question into the contact form (editable, client-side
   only)? The lead suggests yes.
4. The provider workspace's monthly ceiling. The design uses $20 against a $15 ledger
   month; does he want other numbers, and does he accept that hitting the ceiling
   disables the agent for everyone until it is raised or the month turns?
5. Which cheeky line (a, b or c), and the wording of the available and unavailable
   lines.
6. Does he have a Console account (separate from claude.ai) with prepaid credits, or
   will he create one?
7. Is there anything the agent must never say beyond the knowledge repo's `policy.md`?
   A list would let the output check enforce it.
8. Which thinking concept: (a), (b), (c), or a blend, after seeing the spike?
9. Page ambition: level 2 for the first release, as the lead proposes, or something
   else?
10. Generated pages private to the visitor, as proposed, or shareable?
11. Is the export committed into this public repo (the lead suggests yes, since it is
    the public export) or fetched in CI from the private repo?
12. Should unanswered questions later flow straight into the knowledge repo's weekly
    job pull request, or only appear in the digest he reads?
13. Can the Langfuse API delete traces on Hobby? If yes, the retention job deletes them
    at the same age as SQLite. If not, traces outlive SQLite and the lead decides
    whether that is acceptable. The terms make no retention promise either way.
