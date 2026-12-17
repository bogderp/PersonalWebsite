# Ask agent: design

Date: 2026-12-17. Branch: `ask-agent`.

This document replaces the `POST /api/ask` bullet and the "Stack variables" list in
`2026-12-09-site-rewrite-design.md`. Where the two disagree, this one wins.

Every decision is tagged. **owner** means the owner said it. **lead's call** means the
lead decided for him with a one-line reason, and he can overrule it. Nothing tagged
lead's call has been agreed to by the owner.

## Intent

A visitor can ask an AI agent about the owner's work and get a short, grounded answer.
The agent draws only on the public export of the owner's private career-knowledge
repo. Behind it sit heavy rails and hard limits, so a public endpoint holding a paid
key cannot be turned into a free general-purpose model or a bill.

The agent can also answer with a generated page: a few blocks of real content from the
export and a dot model built for the question, drawn by the site's own WebGL engine.

Two reasons it exists. It is the strongest proof of the site's claim, that he builds
production AI agents. And the questions visitors ask tell him what to write down and
what the site should highlight.

The earlier `/api/ask` plan was a rudimentary stream with a spend cap. The owner always
meant to revisit it. **owner**

## Decision register

| # | Decision | Tag |
| --- | --- | --- |
| 1 | An agent answers visitors about him from the knowledge repo's public export; heavy rails, hard limits | owner |
| 2 | On a limit: a tasteful message and an offer to reach him in a modal | owner |
| 3 | Mastra and Langfuse are not required | owner |
| 4 | Tracking exists to see which questions and genres come up, then enrich the knowledge data and decide what the site highlights | owner |
| 5 | The droplet may be expanded ($6 now; $12 for 1 vCPU / 2 GB; $18 for 2 vCPU / 2 GB) | owner |
| 6 | The how is delegated to agents | owner |
| 7 | The agent may chat or generate a page for the ask, if it pertains to him and a meaningful page can be made from the data using WebGL and auto-generated high-fidelity dot models | owner |
| 8 | The page feature need not work without JS, because using the agent requires JS | owner |
| 9 | Visitors expect to wait; about 300 ms more for the dots to become renderable is fine | owner |
| 10 | On a limit, the home page says the agent is unavailable, "too many conversations", or something cheeky (so many people want to hire him it took the agent down) | owner |
| 11 | While the agent is thinking, the dots must represent it thinking "in a super sick way": a showpiece, not a spinner (owner item 9) | owner |
| 12 | Runtime, model, credential, output shape, page ambition, engine change, state, limits, bot defence, tracking, droplet size, status states, labels (sections below) | lead's call |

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

| Constraint | Source |
| --- | --- |
| `api` container has `mem_limit: 128m`; importing the `anthropic` SDK alone takes 111 MB RSS against a 56 MB base | runtime.md section 3 |
| Droplet is 1 vCPU / 1 GB / no swap today | rewrite spec; owner item 5 |
| Python 3.15 in `python:3.15-slim-trixie`; `anthropic` 2.22.0 installs and imports there | runtime.md section 3 |
| CSP is same-origin (`connect-src 'self' wss://$host`); site is cookie-free | rails.md section 0 |
| Client IP comes from host nginx's overwritten `X-Forwarded-For`, trusted only while the web port stays on loopback | rails.md section 0 |
| Anthropic structured output: no recursive schemas, no `oneOf`, no length or numeric bounds, 20 strict tools max, 24 optional parameters, 16 union-typed parameters | runtime.md section 4 |
| Console API key only; subscription credentials are not permitted for a public product | runtime.md section 6 |
| The prompt is public-only, about 10K tokens by his estimate | rails.md section 0 |
| Home route budgets from the rewrite spec still apply: initial JS 5 KB, route total 90 KB gzip | rewrite spec |
| The private `policy.md` in the knowledge repo is the conduct source; this document does not copy it | rails.md section 0 |

## Approaches considered

### Runtime

| Option | Memory (import RSS) | Verdict |
| --- | --- | --- |
| Anthropic Python SDK, direct | 111 MB | **Picked** (lead's call). Least code and dependencies; the tool handling is a few lines because the tools only emit UI signals. |
| Pydantic AI | 147 MB | Rejected. +36 MB over the SDK for features that are a few lines of SDK code. |
| Claude Agent SDK | 102 MB on macOS, not measured on Linux | Rejected. Ships a 321 MB package and a coding-agent binary; wrong tool. |
| Mastra (Node) | not measured | Rejected. A second language, runtime and container for a single-agent job. Not required by the owner. |

### Where it runs

Inside `api`: no, 128 MB leaves about 17 MB after the import. In its own `ask`
container with 192-256 MB, from the same image, holding the only copy of the key:
**picked** (lead's call; runtime.md section 3).

### Conversation state

| Option | Verdict |
| --- | --- |
| Client resends history | Rejected. Fake assistant turns, stuffed context, bigger requests. |
| Client resends an HMAC-signed transcript | Rejected. Larger, replayable, needs key rotation. |
| Server holds the turns; client sends `{conversation_id, message}` | **Picked** (lead's call; rails.md section 2). Bounds input and removes fake turns structurally. |

### Output shape

| Option | Verdict |
| --- | --- |
| Two requests: answer, then page | Rejected. Doubles latency and cost. Kept only as one repair retry. |
| `output_config.format` wrapper `{answer, page?}` | Rejected. The answer cannot stream as prose, and it may invalidate the cache. |
| One request, short streamed text plus up to three output-only tools | **Picked** (lead's call). |

### Page ambition

| Level | What the agent can do | Verdict |
| --- | --- | --- |
| 1 | Arrange existing blocks and existing formations | Included as the floor and the fallback. |
| 2 | Level 1 plus a dot model built for the ask from a fixed vocabulary: node-and-edge graphs, timelines, bars, named shapes with parameters | **Picked as the first release** (lead's call). The owner was asked which level and has not answered. |
| 3 | Compose scenes from primitives, words and outlines | Not in the first release. The page format must leave room for it without a rewrite. |

Level 3 needs a path parser and text-to-dots (engine.md); both put model-chosen
content in front of the renderer, which is why it waits.

### Tracking

| Option | Verdict |
| --- | --- |
| Langfuse Cloud Hobby, EU | **Picked as an add-on** (lead's call). Topics (beta) groups questions by intent and names clusters; $0, no server memory. |
| Langfuse self-hosted | Rejected. Official minimums are about 7 CPU and 19.5 GiB; a droplet cannot hold it. |
| PostHog AI observability | Alternative. Clustering threshold sources conflict. |
| Phoenix, Opik, Helicone | Dropped: no confirmed clustering; Opik has no 3.15 classifier; Helicone is in maintenance mode. |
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
   |  POST /api/ask  (SSE)      GET /api/ask/status      GET /api/ask/page/<id>
   v
host nginx (limit_req, limit_conn) -> web container nginx -> ask container
                                                          |-> Anthropic API (workspace key)
                                                          |-> SQLite: conversations, ledger, counters, turn log
                                                          |-> Langfuse Cloud EU (masked)
api container: /api/contact, status, eggs, sky (no key, 128 MB, unchanged)
```

Compose gains an `ask` service (192-256 MB). `ANTHROPIC_API_KEY` moves from `api` to
`ask`. Environment variables for `ask`: `ANTHROPIC_API_KEY`, `ASK_MODEL`,
`ASK_DAILY_SPEND_CAP`, and the Langfuse keys. **lead's call.**

Where `/api/ask` goes today: both nginx configs already carry an exact-match
`/api/ask` block with buffering off and a 120 s read timeout. The container block
points at `api`; it must point at `ask`, and the status and page routes need a prefix
match. The host block gains `limit_req` and `limit_conn`; the container block gains
`client_max_body_size 4k`.

### Request flow

1. The page opens the island. The client solves a proof-of-work challenge when it
   starts a conversation (single-use, 2-minute expiry, about 0.3 to 0.8 s on a phone).
2. `POST /api/ask` with `{conversation_id, message, website, elapsed, page?: true}`.
   `website` is the honeypot; `elapsed` must be at least 1500 ms for the first
   message. A honeypot or timing failure returns a short canned in-topic reply with no
   model call.
3. The server checks input (600 characters, control characters stripped), then the
   limits, then reserves in the ledger, then builds the context from the stored turns.
4. One Anthropic request, streamed. The text streams to the visitor as it arrives.
5. The model may end with tool calls (below). The server validates each, then sends
   `sources`, `contact` and `page` events after the text.
6. The ledger settles from the reported usage. The turn is logged and traced.

### The model call

| Setting | Value | Tag |
| --- | --- | --- |
| Model | `claude-haiku-5-5`; the id is the `ASK_MODEL` variable | lead's call |
| Fallback | `claude-sonnet-5-5`, taken only if the CI eval fails on Haiku | lead's call |
| Caching | system prompt cached; 5-minute lifetime on Haiku; 1-hour on Sonnet if it ships | lead's call |
| `max_tokens` | about 600 for chat, about 4,000 only for a page request | lead's call |
| Tool choice | `auto`; tool list byte-identical on every call | lead's call |
| Effort | set low explicitly and held constant | lead's call |
| SDK retries | low or zero; provider spend errors are never retried | lead's call |

"Haiku is good enough" is untested until the eval runs. The eval is the knowledge
repo's `evals/questions.yaml` plus about 10 adversarial cases (role-play, "admit X",
off-topic, injection inside a quoted doc), run on both models in CI against a separate
eval workspace key. Ship Haiku if it passes the agreed bar; otherwise Sonnet. Opus is
not justified. A page request that Haiku handles badly can be routed to Sonnet alone;
that costs a second cache write.

Cost, from runtime.md: about $0.003 to $0.008 per 5-turn chat on Haiku, about $0.06 to
$0.15 on Sonnet; a page about $0.002 to $0.003 on Haiku or $0.03 to $0.055 on Sonnet.
At 30 conversations a day, rough monthly cost is $3 to $7 on Haiku against $53 to $140
on Sonnet.

### Credential and provider caps

Console API key in a new workspace (`site-ask`), never the default workspace and never
the Claude Code workspace. A subscription or Claude Code credential is not permitted:
the legal page says developers building products "should use API key authentication
through Claude Console" and that routing requests "through Free, Pro, Max, or Ultra
plan credentials on behalf of their users" is not permitted
(https://code.claude.com/docs/en/legal-and-compliance, quoted in runtime.md section 6).
**lead's call.**

The workspace has a monthly spend limit of $20 and rate limits well below the
organization's. An organization spend limit is the outer wall. The provider's own-limit
HTTP 400 ("You have reached your specified ... usage limits") and the tier-cap HTTP 429
(`enforced_spend_limit_reached`) both map to `site_budget_exhausted` and are never
retried (runtime.md section 7).

### Tools: output-only, no side effects

rails.md says "no tools". Its intent is that the model cannot act on the world or read
anything beyond the prompt. The three tools keep that intent: they have no side
effects and read no data. Each is a typed way to say something the visitor's screen
renders, and the server validates it before the browser sees it. The model has no web
access, no code execution and no file access. **lead's call.**

| Tool | Arguments | Server validation |
| --- | --- | --- |
| `show_sources` | `doc_ids[]` | Every id must exist in the export; unknown ids are dropped. |
| `offer_contact` | `reason` (enum) | Enum checked, including capitalisation. |
| `build_page` | `blocks[]`, `dot_model` | Schema, doc ids, enums, numbers clamped; see Generated pages. |

All three are `strict: true`. Strict output is not proof of validity: a `refusal` or
`max_tokens` stop can return non-conforming output, and enum values can differ in
capitalisation, so the server treats those as failures and validates everything. If the
model emits `build_page` on a chat turn, it is truncated and dropped. A failed
`build_page` gets at most one repair retry.

### Conduct rails

| Layer | Decision |
| --- | --- |
| System prompt from the knowledge repo, policy first | Yes |
| Server-held history | Yes (required) |
| Structural: no web, no code, fixed model, non-text refused, control characters stripped, 600-character cap | Yes |
| Pre-check classifier call | No at launch; add only if logs show off-topic spend above 20 percent of the daily budget |
| Deterministic pre-filter | Flag and log only; never refuse on keywords |
| Output check | Cited doc ids must exist; a blocklist only if the owner supplies a list (open question) |
| Visible label: "AI, not Bogdan", sources on every answer | Yes |
| Adversarial evals in CI | Yes |

All **lead's call**, from rails.md section 2.

### Limits

Dollars are rescaled for Haiku from rails.md's Sonnet figures. All limits fail closed:
if the limiter or ledger cannot be read, the answer is `agent_unavailable` and no
provider call is made. The ask code catches SQLite errors itself, because the contact
route today would return an unhandled 500. **lead's call** for the whole table.

| Limit | Value | Where |
| --- | --- | --- |
| Body size | 4 KB | container nginx |
| Message length | 600 characters | ask |
| User turns per conversation | 8 | ask |
| Conversation idle / lifetime | 30 minutes / 2 hours | ask |
| New conversations per visitor per day | 3 (IPv6 per /64, UTC day) | ask |
| Messages per visitor per day | 30 | ask |
| Requests per minute | `limit_req` 6 per minute, burst 3, status 429 | host nginx |
| Requests per visitor per hour | 20 | ask |
| Concurrent streams | 1 per visitor, 4 global; one uvicorn worker | ask, in memory |
| Output tokens | about 600 chat, about 4,000 page | ask |
| Global requests per day | 300 | ask |
| Global dollars per day | $1 | ask ledger |
| Global dollars per month | $15 | ask ledger |
| Provider workspace per month | $20 | Anthropic Console |
| Page generations | 1 per conversation, 2 per visitor per day, 10 global per day, 1 concurrent | ask |

The visitor key is an HMAC of the IP (the /64 for IPv6) under a server secret. Raw IPs
are never stored.

**Ledger.** Reserve-then-settle inside `BEGIN IMMEDIATE`, the pattern in
`api/app/ratelimit.py`. Before the call, add a worst-case reservation computed from the
configured model's price table; refuse if the day or month plus the reservation would
exceed its cap. After the stream, replace the reservation with the cost from reported
usage (input, cache write, cache read, output). If the client disconnects, keep the
reservation. Reservations older than 5 minutes settle at their reserved value on the
next call. Store integer micro-dollars. An unknown model id bills at the highest known
price. Page generations keep their separate counts above.

### Limit-response contract

The UI is built from the `outcome` string, not the HTTP status. Before a stream starts
the reply is JSON `{"outcome": ...}`. If a limit trips mid-stream, the stream ends with
an `event: outcome` carrying the same body; the connection is never cut silently.
**lead's call**, from rails.md section 5, plus the last column.

| outcome | HTTP | Chat UI | Contact modal | Home status |
| --- | --- | --- | --- | --- |
| `conversation_limit` | 429 | Input disabled, thread visible | Offer button | Unchanged |
| `visitor_daily_limit` | 429 | Input disabled, reset note ("tomorrow, UTC") | Open the offer | Unchanged |
| `rate_slow_down` | 429 with `retry_after` | Short pause, input re-enables | No | Unchanged |
| `site_budget_exhausted` (global day, month or request caps; provider 400 and 429 spend errors) | 503 | Input disabled, no mention of money | Large offer | Site limit (cheeky) |
| `off_topic` | 200, flagged `refusal` | Normal one-sentence decline plus two suggested on-topic questions | No | Unchanged |
| `rejected_input` | 422 with `field` | Inline field error | No | Unchanged |
| `agent_unavailable` (provider down, ledger or limiter unreadable, key unset, challenge failed) | 503 | Retry button; after two failures offer contact | After second failure | Unavailable (plain) |
| `bot_suspected` | 200 canned reply, or 403 for bad proof of work | Looks normal; proof of work re-solves silently | No | Unchanged |
| `page_limit` | 429 | Keep chat; answer as text | Offer | Unchanged |
| `page_budget_exhausted` | 503 | Chat continues as text | No | Unchanged |
| `page_invalid` (failed twice) | 502 | Silent fallback to the text answer, logged | No | Unchanged |
| `page_expired` | 410 | Label, "ask again" link | No | Unchanged |

A per-visitor limit never touches the home page. Inside the chat it is written in a
personal, non-cheeky voice. Example lines for these are in rails.md section 5 and
section 7 as drafts; the owner picks the wording.

### Home page status

`AskInvite` today shows "Agent status: checking", hidden until a check lands, read from
`/api/status`. It now reads `GET /api/ask/status` (public, no store), which returns one
of three states. With JS off the line stays hidden, as it does today. **lead's call.**

| State | When | Voice |
| --- | --- | --- |
| `available` | Ledger readable, caps not reached, key set | Plain, short |
| `site_limit` | Same condition as `site_budget_exhausted` | Cheeky, with a "reach out" link that opens the contact modal |
| `unavailable` | Fault, unreadable ledger, missing key, or the ask container unreachable | Plain, same link |

The cheeky line also shows if a bot burned the budget. This is accepted. **lead's
call.** The link falls back to the existing contact form when JS cannot open the modal.

Candidate site-wide lines (**the owner picks**; first person, no exclamation marks):

- (a) "The agent is off the clock. Too many people tried to hire me today, so you get the real one. Reach out."
- (b) "Fully booked. The agent hit its conversation limit for today, which I'm taking as a compliment. Reach out and I'll answer myself."
- (c) "Agent unavailable. It talked to so many recruiters today that it needs a lie-down. I'm still reachable."

The `available` and `unavailable` lines have no candidates yet; they are plain copy for
the owner to write or approve.

### Contact modal

Offered at limits, as in the table. No modal exists today (the contact form is inline
and enhanced in `web/src/contact/enhance.ts`), so the modal is new, built on the
existing form and its `limited` state. Changes to `POST /api/contact`:

- The allowed `return` values widen, or `return` is ignored in JSON mode.
- An optional `source` enum (`ask` or `form`) is added, recorded in the email so he
  sees which messages came from a limit.
- An optional `conversation_id` (opaque, not content) is accepted only when the
  visitor ticks an unchecked box "include this conversation".
- The contact limiter is unchanged (shared `hits` table), so a limit hit does not
  unlock unlimited contact requests.

The last question is prefilled client-side into the message field, editable, with the
note "your question is copied here; nothing is sent until you press Send". The server
never forwards chat text to the contact path on its own. This is **lead's call**; the
owner has not answered (open question).

### Generated pages

The model never writes HTML, JS or shaders. It returns a description; the site's code
renders it. **lead's call.** The rule is a server property, not a prompt promise.

**Description (flat, versioned).** `{version, title_key, blocks[], dot_model}`. No
nesting, no recursion, no unions beyond one `kind` enum per object, to stay inside the
schema limits above. `version` and a `kind` discriminator are what leave room for level
3: new kinds are added without changing the old ones.

- `blocks`: at most 6, `type` from a closed enum (`fact`, `timeline`, `stat`,
  `skills`, `project_card`, `quote_from_doc`). Content is `{doc_id, fact_id}` into the
  export; the server resolves the text, so the model cannot author fact text.
- Model-written copy: at most 3 captions per page, each at most 140 characters, plain
  text, no URLs, no markup characters, letters, digits and common punctuation only.
  A caption with a digit or a capitalised proper noun that is absent from the
  referenced docs is rejected; the page falls back to reference-only blocks.
- Links: none from the model. The site derives any link from a doc id and a server
  allow-list.
- `dot_model` (level 2): a `kind` from a fixed vocabulary (node-and-edge graph,
  timeline, bars, named shape with parameters), a palette from the existing palette
  ids, and numeric parameters clamped on the server and again in the renderer to the
  device's quality level. The renderer ignores unknown keys. No free-form points, and
  no text-to-dots with model-chosen strings.
- Every rendered string goes through `textContent`.

**Engine change** (engine.md, lead's call):

- One new `dynamic` formation. Its build reads a validated description from the
  context and produces dots from the `Group` shapes the diagram formations already
  use; named shapes and bars and timelines are mapped onto them. Builds already run in
  the worker pool, so nothing blocks the main thread.
- A bind path after boot. Today a formation is chosen by `data-formation` markup read
  once at boot and by a closed id set. The builder adds a call that hands the
  description to the director and starts a transition to the `dynamic` formation.
- Reduced-motion and no-WebGL visitors get the dotted-SVG twin (`svgPath`), not
  posters. Reduced motion skips the engine today, so the generated page must render the
  twin on its own.
- Blocks render client-side. The existing block components (`WorkFeature`, `Section`,
  `Prose`) are Astro and render at build time; the experience, skills and projects
  data sits inline in `about.astro`. The builder extracts the data and writes client
  renderers for the closed block set.

**Waiting as motion.** The short text streams first. The dots show the thinking state
(next section) and settle into the generated model when the description arrives. About
300 ms more for the dots to become renderable is accepted by the owner (decision 9);
the rest of the wait is the model's output time, which is not yet measured.

**Privacy and labels.** Pages are private to the visitor. The server holds the
validated description under a random 128-bit `page_id` for the conversation's 2 hours;
`GET /api/ask/page/<id>` returns it with `no-store` and `noindex`; an unknown id shows
"this page has expired". The URL carries only the id, never content, so a crafted link
cannot show attacker text. A fixed label, rendered by the site and not removable, tops
every page: "Generated for your question, from public notes about Bogdan. Not written
by him." The visitor's question appears escaped beneath it, with "ask again" and
"contact Bogdan". Sharing is deferred; if added later it needs a fixed path, the label,
re-validation, and owner removal. **lead's call.**

### Thinking state

The owner wants the dots to represent the agent thinking in a super sick way. The bar
is a showpiece, not a spinner. **owner**

Lead's calls, each reversible by the owner:

1. The motion is driven by real events from the stream, not a timer: request sent,
   first token, each cited source, page description arrived.
2. This replaces the plainer "dots gather while the agent works" idea.
3. The concept is chosen by a throwaway spike the owner reacts to before stage A's UI
   is built, so this document lists candidates and does not fix one.
4. Reduced-motion and no-WebGL visitors get a plain text "thinking" line.

| Candidate | Idea |
| --- | --- |
| (a) Knowledge constellation | Each knowledge file is a cluster of dots; the ones actually cited flare. |
| (b) Dispatch | A lead cluster sends streams out to those clusters; the returning streams assemble the answer's model. Echoes the agent-team graph on `/agents`. |
| (c) Murmuration | A flock that tightens with the token rate. |

Lead's pick to spike first: (b) on top of (a). Both depend on knowing which docs are
cited, so the stream must carry a source event as soon as the model names one, ahead of
the final `sources` event. The builder sizes this against the engine's slot and
quality limits.

### Where it lives

On the existing `/agents` page, entered from the home page's `AskInvite` ("Ask me
anything"). The `/agents` page keeps its suggested answers from `ask.yaml` as the
no-JS and agent-down content. The chat and page view are a lazily hydrated island, so
they add nothing to the home route's JS budget. **lead's call.**

### Tracking

Two stores, both **lead's call** except the purpose (owner, decision 4).

**Turn log in SQLite (primary for pages, fallback for everything).** One row per turn:
conversation id, turn index, visitor key hash, question, answer, model, usage fields,
cost, latency, outcome, `limit_name`, refusal type, flags (injection hint, off-topic,
honeypot, proof-of-work failure), and an "agent could not answer" flag. For pages it
also holds the description JSON plus extracted `page_kind`, `component_types` and
title. Kept 90 days with a hard delete job. Structured one-line logs go to stdout;
Docker rotates them.

**Langfuse Cloud Hobby, EU.** One trace per conversation, one generation per turn,
`session_id` equal to the conversation id. A page is a `build_page` observation tagged
`page:yes`, with a short `page_kind` string in the trace output so clusters see that
rather than the JSON. Emails and phone numbers are masked before export
(`mask_otel_spans`). Hobby gives 50k units a month and 30 days of access; at 30
conversations a day, units are about 10k a month by observe.md's estimate. The SDK adds
about 31 MB to the ask container's import (142 MB total), which fits.

**First task, before anything else in the tracking work.** Create a free Langfuse
project and test whether Topics (a) is available on Hobby and (b) works with an
Anthropic model for summary and grouping and some embedding model without an OpenAI
key. If yes, Langfuse is the primary view and SQLite the page companion. If no, the
SQLite log plus a grouping job is the primary view and Langfuse is optional. Topics
wants at least 150 traces to be meaningful (minimum 10 for a snapshot).

**Weekly digest.** A job reads the week's questions, asks one model call for topics,
counts, example questions and an unanswered list, and writes it where the knowledge
repo's existing weekly job picks it up. The digest's cost goes through the ledger.
Langfuse's 30-day window is not a limit because SQLite keeps the data.

**Privacy line** near the input: questions are stored to improve the site and the
agent, processed by Anthropic and (if used) Langfuse, and visitors should not type
personal data. A short privacy paragraph names the sub-processors. Langfuse Hobby
cannot auto-delete, so the SQLite deletion promise holds for SQLite only; see open
questions.

### Droplet

Move to the $12 plan (1 vCPU / 2 GB) with "Downscale anytime" ticked, so it stays
reversible. A second vCPU is not needed; the work is network-bound. This is an
owner-only action. **lead's call.**

## Delivery stages

One design, two stages on the same endpoint. **lead's call.** Stage A ships alone.

| Stage | Contents |
| --- | --- |
| A | thinking-state spike first, then the thinking motion; `ask` container and compose change; nginx routes and limits; chat island on `/agents`; server-held conversations; ledger and all limits; limit outcomes and messages; contact modal; home status states; SQLite log and Langfuse (after the Topics test); CI eval; weekly digest |
| B | `build_page`; description schema and validation; `dynamic` formation and bind path; client block renderers; SVG twin; page store and label; page limits and logging |

## What is left to the builder

- Exact proof-of-work difficulty and the challenge format.
- Exact reservation amounts (computed from the configured model's prices) and the
  per-visitor page counters' storage layout.
- The SQLite schema, indexes and migration approach; whether the ask service shares
  the `api-data` volume or has its own.
- How the export reaches the ask container (baked into the image or mounted) and how
  the doc and fact ids are indexed.
- The system prompt's assembly from the export and policy file, and the token count.
- The strict tool schemas within the schema limits.
- The thinking-state spike and its stream events (see Thinking state).
- The visual vocabulary of the `dynamic` formation: shapes, parameters, clamps, the
  gathering motion, and the modal and chat UI design.
- Where the weekly digest job runs (in `ask` or in the knowledge repo's CI).
- The nginx ask-route details for the web container and the host.
- Test plan: unit tests for the limiter and ledger, the validator, the eval harness,
  e2e for the three home states and the limit modal.

## To verify during build

- Real token count of the knowledge export (10K is the owner's estimate; use
  `count_tokens`).
- Streaming usage when a client disconnects mid-stream; the ledger is not trusted
  until tested.
- Seconds per page and time to first token on Haiku and Sonnet.
- Haiku against Sonnet on strict-rule Q&A and prompt injection (the eval).
- Whether forced `tool_choice` returns 400 on Haiku 5.5 (the design uses `auto`).
- RSS of the `ask` container under a live streamed request.
- How promptly a workspace spend limit trips, behaviour at zero prepaid credit, and
  whether workspace rate limits are available on his tier.
- Topics availability and embedding provider on Hobby (the first task above); how to
  delete traces on Hobby; Langfuse SDK behaviour on Python 3.15 (classifier only).
- `limit_conn` semantics and the host nginx version.
- Real traffic behind shared addresses (carrier-grade NAT) against per-visitor limits.
- Numeric clamp bounds against the engine's real limits (the rails.md figures are
  proposals); the SVG twin for named shapes (it exists for diagram groups only).
- Whether any modal component exists already (none was found).
- Turnstile and ALTCHA cookie and data claims, only if either is ever adopted.

## Open questions for the owner

1. Visitor text stored at Langfuse in the EU and possibly embedded by a third-party
   model (OpenAI is the only embedding model named in the docs): acceptable?
2. Retention for visitor text. The design proposes 90 days in SQLite; Langfuse Hobby
   cannot enforce a deletion date.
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
