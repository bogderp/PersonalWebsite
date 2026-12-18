# Ask Agent, Stage A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor on `/agents` can ask a short-answer, source-citing AI agent about the owner's work, behind hard limits, a dollar ledger and bot defence, with tracking, a weekly digest and a CI eval; the thinking-state spike runs beside it.

**Architecture:** `chat` is its own microservice: its own top-level `chat/` package, lockfile and image (`ghcr.io/bogderp/site-chat`), entry point `app.main:app`, and the only copy of the key. `api` is untouched. It keeps conversations, counters, the ledger and the turn log in one SQLite file, calls Anthropic through a thin `ModelClient` seam (faked in every test), validates two output-only tools, and streams SSE. The chat is a lazily loaded island on `/agents`; every visitor-facing line lives in one content file.

**Tech Stack:** Python 3.15, FastAPI, uvicorn (one worker), `anthropic` SDK, `langfuse`, `pyyaml`, SQLite, pytest, ruff, uv; Astro, TypeScript, Vitest, Playwright; Docker Compose, nginx, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-17-ask-agent-design.md` (the authority). Stage B (pages, `dynamic` formation) is a separate plan; this one reserves its `page` event and route.

## Global Constraints

- Python `>=3.15,<3.16`, uv only. Ruff as in `api/pyproject.toml` (line length 100; E, F, I, UP, B). `chat` is a separate service and image (owner, 2026-12-17): code in `chat/app/`, tests in `chat/tests/`, run from `chat/` with its own `pyproject.toml` and `uv.lock` (Python 3.15, uv, same ruff settings). `api/pyproject.toml` gains nothing and `chat` imports nothing from `api`; it carries its own small copies of the client-IP helper, the SQLite limiter pattern, the SMTP mailer and the settings. Dependencies change only through `chat/pyproject.toml` and `chat/uv.lock`, owned by Task 2; a later task that needs a new dependency is blocked by Task 2, adds it there with `uv add` and lists both files in `Owns`.
- Comments explain why, never what; default to none. Function doc comment at most 4 lines, inline at most 2, file header at most 6. Commit message: subject plus one tight paragraph. Commit locally per task; never push, the lead pushes.
- Workers start from the `ask-agent` branch tip, not `master`. Do not run `bd`; the lead writes the tracker. Report to the lead when done.
- Only one preview runs, on port 4400. A worker that starts another server stops it when done. UI work goes on 4400 for the owner as soon as it renders; tests run after or alongside.
- A local API on port 8000 and a leftover `web/dist` hide failures CI shows. No test may depend on either; stub `**/api/chat/**` in Playwright and use `CONTENT_SET=example` for fixtures.
- Every automated test uses a faked model client. No test reaches the network, the real key or `content/real`.
- Before writing a call to the Anthropic or Langfuse SDK, check current docs (Context7). Where this plan lists a shape as "unconfirmed", confirming it is that task's first step.
- Model `claude-haiku-5-5` via `CHAT_MODEL`; fallback `claude-sonnet-5-5`. Key only in the `chat` container's environment, never logged, and absent from `api`. `chat` memory 192-256 MB (`mem_limit: 256m`); `api` stays 128 MB, `web` 32 MB.
- Same-origin only, no visitor cookies, no third-party script. CSP `connect-src 'self' wss://$host` is unchanged.
- No raw IP in storage or logs; the visitor key is an HMAC of the IP (the /64 for IPv6), UTC day windows.
- Every limit fails closed: an unreadable limiter or ledger means `agent_unavailable` and no provider call. SQLite errors are caught in chat code, never an unhandled 500.
- The tool list sent to the model is byte-identical on every call; changing it invalidates the cache.
- Every reply carries its sources. No per-reply AI label (owner); the terms panel names it an agent before the first question, and the input stays unusable until the visitor presses Start. The site-limit and budget copy never mentions money.
- The terms promise only what the system does: every number in them comes from settings through `GET /api/chat/status`, never from copy text.
- All visitor-facing lines live in `content/<set>/ask-agent.yaml`. Code holds no visitor-facing sentence.
- The rest of the site works with JavaScript off and with the API down. The agent UI may require JS.
- Home route budgets: initial JS 5 KB, route total 90 KB gzip. The chat island adds nothing to the home route.
- The repo is public: example content is invented and generic, with no real employer, customer or product names.
- Playwright specs carry `@both` or `@real`, name no timeouts (`tests/unit/e2e-guard.test.ts`), call `stubStatus` and stub `**/api/chat/status`.

## Review Focus

Failure modes the spec implies that no single spec line tests. Each has its test in the named task.

1. Model emits garbage: unknown doc ids, `Hire` for `hire`, a `refusal` stop or a `max_tokens` truncation mid tool call. The text stands, the bad tool is dropped, nothing 500s. (Tasks 7, 11)
2. Client disconnects mid-stream: the reservation stays, the stream slot is released, the turn is still logged. (Tasks 8, 11)
3. One visitor, two tabs or a double Enter: the second stream gets `rate_slow_down`, never a queue or a 500. (Tasks 8, 11)
4. A quote that differs from the doc only in whitespace passes the verbatim check; curly versus straight quotes or case fails it. (Task 6)
5. UTC midnight and month turnover: daily counters and the day cap reset, a reservation made before midnight settles against its own day. (Task 8)

---

## File Structure

```
chat/                pyproject.toml uv.lock Dockerfile   (own service and image, nothing shared with api/)
chat/app/            config store copy usage mailer knowledge model tools ledger limits visitor
                    botdefence recorder deps turn router status jobs digest evals main  tracking/
chat/tests/          conftest fakes test_*  golden/tools.json
chat/scripts/        topics_probe.py verify_live.py
content/<set>/      ask-agent.yaml   (both sets)      content/example/knowledge/  (fixture export)
web/src/chat/        types client pow chat view limits-ui thinking thinking-particles
web/src/lib/        ask-status.ts
web/src/contact/    modal.ts         web/src/components/contact/ContactModal.astro
deploy/             site.compose.yml nginx/chat-limits.conf check-chat-config.sh smoke.sh RUNBOOK.md
compose.dev.yml     (chat service)      web/astro.config.ts (dev proxy)      .github/workflows/ci.yml
```

## Order

Wave 0 (any time, own branch): Task 0, the spike. Wave 1: Tasks 1-5. Wave 2: Tasks 6-10. Wave 3: Tasks 11-13. Wave 4: Tasks 14-17. Wave 5: Tasks 18-20. Wave 6: Task 21. Tasks in a wave own disjoint paths. Tasks never wait on Task 0 except Task 20.

## Shared Interfaces

**Routes** (all same-origin, all served by the `chat` service; the container nginx sends `/api/chat` exact and `/api/chat/` prefix to `http://chat:8000`):

| Route | Request | Reply |
| --- | --- | --- |
| `GET /api/chat/challenge` | none | `{challenge_id, nonce, bits, expires_in}` (120) |
| `POST /api/chat/conversation` | `{challenge_id, counter, terms_version}` | `{conversation_id}`; bad proof: 403 `{outcome:"bot_suspected"}`; missing or stale `terms_version`: 422 `{outcome:"rejected_input", field:"terms_version"}` |
| `POST /api/chat` | `{conversation_id, message, website, elapsed}` | SSE stream, or JSON `{outcome,...}` with the outcome's status when the first event is an `outcome` |
| `GET /api/chat/status` | none | `{state, limits: {msg_max_chars, turns_per_conv, convs_per_visitor_day}}` (the values of `chat_msg_max_chars`, `chat_turns_per_conv`, `chat_convs_per_visitor_day`), `Cache-Control: no-store` |
| `GET /api/chat/page/<id>` | none | stage A: always 410 `{outcome:"page_expired"}`, `no-store`, `X-Robots-Tag: noindex` |

The proof of work: SHA-256 over `f"{nonce}:{counter}"` (UTF-8) has at least `bits` leading zero bits. Single use. `state` is `available`, `site_limit` or `unavailable`.

**SSE events**, framed `event: <name>\ndata: <json>\n\n`:

| Event | Data |
| --- | --- |
| `text` | `{delta}` |
| `source` | `{doc_id, title}` (title is the doc's frontmatter `title`, else its id) |
| `sources` | `{doc_ids: [..]}` final validated list |
| `contact` | `{reason}`, one of `hire`, `collaborate`, `unanswered`, `direct` |
| `page` | `{page_id, page}` reserved: defined, ignored by the UI, emitted in stage B |
| `outcome` | `{outcome, retry_after?, field?}` ends the stream |
| `done` | `{message_id, refusal}` (`refusal` true when no valid source survived) |

**Outcomes** (HTTP in brackets): `conversation_limit` (429), `visitor_daily_limit` (429), `rate_slow_down` (429, `retry_after`), `site_budget_exhausted` (503), `off_topic` (200, flagged by `done.refusal`), `rejected_input` (422, `field`), `agent_unavailable` (503), `bot_suspected` (200 canned, or 403 bad proof), `page_limit` (429), `page_budget_exhausted` (503), `page_invalid` (502), `page_expired` (410). The last four are defined and rendered in stage A and emitted only in stage B, except `page_expired`.

**Settings** (`ChatSettings`, env name is the upper-case field; defaults in brackets): `anthropic_api_key` (""), `chat_model` (`claude-haiku-5-5`), `chat_daily_spend_cap` (1.00 dollars), `chat_monthly_spend_cap` (15.00), `chat_knowledge_dir` (`/app/content/knowledge`), `chat_policy_file` (""; empty means `<knowledge>/policy.md`), `chat_eval_file` (""; empty means `<knowledge>/eval.yaml`), `chat_secret` (""; empty means generated and kept in `kv`), `chat_pow_bits` (18), `chat_msg_max_chars` (600), `chat_turns_per_conv` (8), `chat_conv_idle_s` (1800), `chat_conv_life_s` (7200), `chat_convs_per_visitor_day` (3), `chat_msgs_per_visitor_day` (30), `chat_reqs_per_visitor_hour` (20), `chat_streams_per_visitor` (1), `chat_streams_global` (4), `chat_reqs_global_day` (300), `chat_chat_max_tokens` (600), `chat_page_max_tokens` (4000), `chat_pages_per_conv` (1), `chat_pages_per_visitor_day` (2), `chat_pages_global_day` (10), `chat_first_message_min_ms` (1500), `chat_retention_days` (90), `chat_sdk_max_retries` (0), `chat_effort` ("low"), `langfuse_public_key` (""), `langfuse_secret_key` (""), `langfuse_base_url` (`https://us.cloud.langfuse.com`, the US region). `ChatSettings` is standalone (`pydantic-settings`, `env_ignore_empty=True`) and carries its own copies of `site_env`, `git_sha`, `data_dir` (`/data`), `public_host`, `smtp_*`, `contact_to` and `smtp_configured`, with the same names and defaults as the api `Settings`. The page-count settings exist in stage A and are enforced in stage B.

**SQLite** (`<data_dir>/chat.sqlite3`, WAL, `BEGIN IMMEDIATE` for every write):

- `kv(key PK, value)`: `secret`, `last_digest_week`, `provider_block_until`.
- `conversations(id PK, visitor, created_at, last_at, user_turns, terms_version)` (`terms_version` is the version the visitor accepted at Start); `messages(conversation_id, idx, role, content, PK(conversation_id, idx))`, text only, tool calls are not replayed.
- `counters(key, window, n, PK(key, window))`: keys `conv:<visitor>`, `msg:<visitor>` windows `YYYY-MM-DD`; `hour:<visitor>` window `YYYY-MM-DDTHH`; `req:global` window `YYYY-MM-DD`.
- `ledger(id PK, kind, day, month, reserved_micro, settled_micro NULL, created_at)`; `kind` is `chat`, `page` or `digest`. Money is integer micro-dollars.
- `challenges(id PK, nonce, bits, expires_at, used)`.
- `turns(id PK, conversation_id, turn_index, ts, visitor, question, answer, model, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_micro, latency_ms, outcome, limit_name, refusal, flags JSON, could_not_answer, page_kind, component_types, title, page_json, validation_json, caption_rejections, clamps)`. The last six are null until stage B.

**Visitor copy**: `content/<set>/ask-agent.yaml`, one object, read by the web build (collection `askAgent`, id `ask-agent`) and by `app.copy.load_copy` (the `chat` image copies `content/<set>/` to `/app/content/`, as the `api` image does). Keys:

```yaml
status: { available, site_limit, unavailable }
outcomes: { <outcome code>: { line, note? } }   # every code above
canned: { bot_reply, off_topic_suggest }
terms: { version, title, lines, contact, start, stale }  # lines hold {turns_per_conv}, {convs_per_visitor_day}; contact is the label of the button on the last line; stale is the "terms changed, reload" line
chat: { placeholder, thinking, send, new_conversation, retry, ask_again, contact_button, sources }
contact: { prefill_note, include_conversation }
page: { label }                                  # reserved for stage B
```

**Python seams** (names are final; all in the `chat` package, `chat/app/`):

```python
# usage.py (Task 2), re-exported by model.py
@dataclass(frozen=True) class Usage: input: int; cache_write: int; cache_read: int; output: int
# model.py
@dataclass(frozen=True) class ModelRequest: system: str; messages: list[dict[str, str]]; max_tokens: int; tool_choice: dict | None = None
@dataclass(frozen=True) class TextDelta: text: str
@dataclass(frozen=True) class ToolCall: name: str; input: object
@dataclass(frozen=True) class Finished: usage: Usage; stop_reason: str
ModelEvent = TextDelta | ToolCall | Finished
class ProviderError(Exception): kind: Literal["spend", "rate", "unavailable"]; retry_after: int | None
class ModelClient(Protocol):
    def stream(self, req: ModelRequest) -> AsyncIterator[ModelEvent]: ...
    async def count_tokens(self, system: str) -> int: ...
# ledger.py (limits.py imports it)
@dataclass(frozen=True) class Denied: outcome: str; limit_name: str; retry_after: int | None = None
# mailer.py (Task 2): copy of the api SMTP mailer
class Mailer(Protocol): def send(self, subject: str, body: str, reply_to: str) -> None
# recorder.py
class Recorder(Protocol): def record(self, rec: TurnRecord) -> None   # TurnRecord mirrors the turns columns
# turn.py
@dataclass(frozen=True) class SseEvent: name: str; data: dict
async def run_turn(deps: Deps, *, conversation_id: str, message: str, website: str, elapsed: int | None, visitor: str) -> AsyncIterator[SseEvent]
```

**Web seams** (`web/src/chat/`): `ChatEvent` union over the SSE table; `ChatClient.start(termsVersion, signal): Promise<string>` and `ChatClient.send(conversationId, message, meta, signal): AsyncIterable<ChatEvent>` (an `outcome` event stands for a pre-stream JSON outcome too); `solve(nonce, bits, signal?): Promise<number>`; `Thinking = { start(host: HTMLElement): void; onEvent(e: ChatEvent): void; stop(): void }`; `openContactModal(opts: { source: "chat" | "form"; prefill?: string; transcript?: string }): Promise<void>` in `web/src/contact/modal.ts` (valid with no `prefill`, no `transcript` and no conversation: the terms panel calls it with `source: "chat"` before Start); `initAskStatus(el: HTMLElement, fetchFn?: typeof fetch): Promise<void>` in `web/src/lib/ask-status.ts`.

---

## Owner entries

Each becomes an issue titled as written. None blocks code work; each unblocks what it names.

- **Owner: create the `site-chat` Console workspace.** Workspace, its own API key, a $20 monthly limit, prepaid credits (spec open question 6). Unblocks Task 19 live runs and Owner: deploy.
- **Owner: CI eval key.** A separate Console key as repo secret `CHAT_EVAL_API_KEY`, and repo variable `RUN_CHAT_EVAL=1`. Unblocks the live run of Task 17.
- **Owner: Langfuse project.** Free, US region (done), public and secret keys. Unblocks Task 1 and the live half of Task 15.
- **Owner: decide the export's home and supply it.** Committed under `content/real/knowledge/` (the lead's suggestion) or fetched in CI; the export needs `EXPORT.json`, `policy.md` and `eval.yaml`. Unblocks the deploy-time check going green, Tasks 17 and 19 live runs.
- **Owner: pick the copy.** Candidate (a), (b) or (c) for the site-limit line, the available and unavailable lines, and the label of the terms panel's contact button (`terms.contact`, drafted as "Get in touch"; open questions 1, 2, 5). Task 3 ships (b) and drafts until then; only the YAML changes. The terms text is the owner's (2026-12-17) and is not up for a pick.
- **Owner: answer the remaining open questions.** 3 (prefill, default yes), 4 (the $20 ceiling), 7 (a never-say list, enables a blocklist), 12 (unanswered questions into the weekly PR). Defaults in this plan stand until then.
- **Owner: react to the thinking spike.** Choose (a), (b), (c) or a blend, and say what to push further. Unblocks Task 20.
- **Owner: deploy `chat` to staging.** After Task 21 and a CI push that publishes `ghcr.io/bogderp/site-chat:staging`: install `chat-limits.conf` before the site blocks, set the Portainer variables, run `deploy/smoke.sh`, run the provider-limit drill (set a tiny workspace limit, watch the 400 form and the home line flip). Blocked by Tasks 18, 19, 21 and the entries above.
- **Owner: read the first digest.** After a week, check limit hits for shared-address (carrier NAT) visitors being cut off. Feeds a decision on the per-visitor numbers.

---

### Task 0: Thinking-state spike (throwaway)

**Issue**
- Title: Spike the dots thinking state on faked events
- Blocked by: none
- Owns: its own branch `ask-agent-spike` off `ask-agent`; nothing merges
- Acceptance: the owner can watch the spike on port 4400 and react; no model call, no test, no production file changed.
- Falsify: not applicable; the owner's reaction is the check.

**Goal.** Let the owner see whether dots can read as an agent thinking "in a super sick way", a showpiece and not a spinner (decision 11), before Task 20 commits to a concept.

**Faked timeline** (the spec's stream contract; a replay button and a speed control are live Studio controls, not URL parameters):

| t (ms) | Event |
| --- | --- |
| 0 | request sent |
| 600, 1300, 2000 | `source` for `roles`, `factory-briefing`, `platform` |
| 2600 | first `text`, then a delta every 60 ms |
| 5000 | `sources`, `done` |
| 6500 (variant "with page") | `page`, `done` moves to 7000 |

**Concept to build first:** (b) dispatch on top of (a) constellation. Each knowledge file is a cluster of dots, a lead cluster sends streams to the cited ones as each `source` lands, and the returning streams assemble a small model that settles when the text ends. Size it against the engine's six slots and its 192, 320, 512, 1024 grid tiers.

**The owner is asked to react to:** does it read as thinking inside three seconds; does it feel like a showpiece; is the settle into the answer right. Say which of (a), (b), (c) or a blend to build, and what to push further.

**Rules.** Branch off `ask-agent`; the preview on 4400 only; stop it when done; reduced-motion and no-WebGL need no handling in the spike. Nothing is kept without a new decision.

---

### Task 1: Langfuse Topics test

**Files:**
- Create: `chat/scripts/topics_probe.py`

**Interfaces:**
- Consumes: Owner: Langfuse project (keys in the environment).
- Produces: five yes/no answers in the issue comment: Topics on Hobby; Topics with an Anthropic summary model; an embedding model without an OpenAI key; a way to delete traces on Hobby; `langfuse` imports on Python 3.15. The confirmed Langfuse call shapes for Task 15.

**Issue**
- Title: Test Langfuse Topics on a free project
- Blocked by: Owner: Langfuse project
- Owns: `chat/scripts/topics_probe.py`
- Acceptance: the issue comment answers the five questions with what was observed; the script sends 12 synthetic traces in 4 topics. It runs with `--no-project --with langfuse`, so it does not touch Task 2's `chat/pyproject.toml`.
- Falsify: `cd chat && uv run --no-project --with langfuse python scripts/topics_probe.py --dry-run` prints `12 traces planned` (fails before: file missing).

- [ ] **Step 1: Confirm the Langfuse call shapes** against current docs. Unconfirmed: how the session id is attached in the current SDK (`session_id` per observation versus a propagation helper), whether `Langfuse(mask=...)` is the masking hook (the spec says `mask_otel_spans`; the docs found show `mask=`), the generation fields for usage and cost, and `flush()`. Write the confirmed forms at the top of the script.
- [ ] **Step 2: Write `topics_probe.py`** with `--dry-run` (prints `12 traces planned`, no network) and a live mode that sends 4 topic groups (roles, factory tooling, platform, off-topic) times 3 sessions, one trace each, `session_id` set.
- [ ] **Step 3: Run `--dry-run`**; expect the line above.
- [ ] **Step 4: Run live** with the owner's keys. Topics needs at least 10 traces for a snapshot; open the project's Topics page (the owner looks if the worker cannot log in) and record the five answers. Try deleting the probe traces.
- [ ] **Step 5: Commit** `chat: add Langfuse Topics probe`.

---

### Task 2: Chat service foundation

**Files:**
- Create: `chat/pyproject.toml`, `chat/uv.lock`, `chat/Dockerfile`
- Create: `chat/app/__init__.py`, `config.py`, `store.py`, `copy.py`, `usage.py`, `mailer.py`, `main.py`
- Test: `chat/tests/__init__.py`, `conftest.py`, `test_config.py`, `test_store.py`, `test_copy.py`, `test_mailer.py`

**Interfaces:**
- Consumes: nothing from `api`. This task mirrors `api/`'s tooling by copy: `chat/pyproject.toml` has the same `requires-python`, ruff settings (line length 100; E, F, I, UP, B) and pytest settings (`testpaths`, `pythonpath`), with dependencies `fastapi`, `pydantic-settings`, `uvicorn`, `anthropic`, `langfuse`, `pyyaml` and dev group `httpx`, `pytest`, `pytest-asyncio` (`asyncio_mode = "auto"`, for the async tests in Tasks 11, 14, 16, 17), `pytest-freezer`, `ruff`; `chat/Dockerfile` is `api/Dockerfile` with `COPY chat/pyproject.toml chat/uv.lock` and `COPY chat/app`, the same base images, `content/${CONTENT_SET}/` copied to `/app/content/`, non-root user `app` (uid 999), a healthcheck on `/api/chat/status`, and `CMD ["uvicorn", "app.main:app", ..., "--workers", "1"]`. Build context is the repo root.
- Produces: `ChatSettings` (standalone, own copies of the shared settings fields) with the Shared Interfaces fields; `SmtpMailer(settings)` and the `Mailer` protocol in `mailer.py` (a copy of `api/app/mailer.py`); `get_settings()`; `Store(path)` with `.init()`, `.connect() -> sqlite3.Connection` (`isolation_level=None`, `timeout=5`) and `.immediate()` context manager (BEGIN IMMEDIATE, COMMIT, ROLLBACK on error); `StoreError` wraps every `sqlite3.Error` raised inside `.immediate()`; `Usage` (frozen dataclass: `input`, `cache_write`, `cache_read`, `output`, all `int`); `ChatCopy` (pydantic, mirrors the YAML) and `load_copy(content_dir: Path) -> ChatCopy`; `CopyError`; `create_app(settings: ChatSettings | None = None) -> FastAPI` with a lifespan that opens the store (docs disabled, no routes yet); fixture `chat_env` in conftest sets `DATA_DIR`, `CHAT_KNOWLEDGE_DIR` to a tmp path.

**Issue**
- Title: Scaffold the chat service: package, lockfile, Dockerfile, settings and SQLite store
- Blocked by: none
- Owns: `chat/pyproject.toml`, `chat/uv.lock`, `chat/Dockerfile`, `chat/app/__init__.py`, `chat/app/config.py`, `chat/app/store.py`, `chat/app/copy.py`, `chat/app/usage.py`, `chat/app/mailer.py`, `chat/app/main.py`, `chat/tests/__init__.py`, `chat/tests/conftest.py`, `chat/tests/test_config.py`, `chat/tests/test_store.py`, `chat/tests/test_copy.py`, `chat/tests/test_mailer.py`
- Acceptance: `cd chat && uv sync --frozen` installs on 3.15; `docker build -f chat/Dockerfile .` succeeds and the image starts as a non-root user; `api/pyproject.toml` and `api/uv.lock` are unchanged; `ChatSettings()` reads every field in Shared Interfaces with its default; `Store.init()` creates all seven tables.
- Falsify: `cd chat && uv run pytest tests/test_store.py tests/test_config.py tests/test_copy.py tests/test_mailer.py -q` (fails before: no module).

- [ ] **Step 1: Write the failing tests**

```python
def test_defaults_match_spec():
    s = ChatSettings()
    assert (s.chat_model, s.chat_msg_max_chars, s.chat_turns_per_conv) == ("claude-haiku-5-5", 600, 8)
    assert (s.chat_daily_spend_cap, s.chat_monthly_spend_cap) == (Decimal("1.00"), Decimal("15.00"))
def test_empty_env_counts_as_unset(monkeypatch): ...   # compose passes "" for unset: CHAT_MODEL="" -> default
def test_init_creates_all_tables(tmp_path): ...        # kv, conversations, messages, counters, ledger, challenges, turns
def test_immediate_rolls_back_on_error(tmp_path): ...
def test_sqlite_error_becomes_store_error(tmp_path, monkeypatch): ...
def test_load_copy_reads_every_key(tmp_path): ...      # builds a temp ask-agent.yaml
def test_load_copy_names_the_missing_key(tmp_path): ... # CopyError message contains "outcomes.site_budget_exhausted.line"
def test_smtp_mailer_builds_the_message_and_logs_in(monkeypatch): ...  # smtplib faked; copy of the api mailer's behaviour
```

- [ ] **Step 2: Run** `cd chat && uv run pytest tests -q`; expect FAIL, no `chat/pyproject.toml` and no module `app`.
- [ ] **Step 3: Create the project** in `chat/` (`uv init --bare` or write `pyproject.toml` by hand as in Consumes, then `uv lock`; confirm every dependency locks on 3.15; if `pyyaml` has no wheel, report to the lead before substituting). Implement `config.py`, `store.py` (DDL as Shared Interfaces, WAL as in `api/app/ratelimit.py`, copied not imported), `copy.py`, `mailer.py`, `main.py`, and the Dockerfile.
- [ ] **Step 4: Run** `cd chat && uv run pytest tests -q && uv run ruff check && uv run ruff format --check`; expect PASS. Then `docker build -f chat/Dockerfile -t ghcr.io/bogderp/site-chat:ci .` from the repo root; expect success.
- [ ] **Step 5: Commit** `chat: scaffold the service, settings and store`.

---

### Task 3: Visitor copy file and web schema

**Files:**
- Create: `content/example/ask-agent.yaml`, `content/real/ask-agent.yaml`
- Modify: `web/src/content/schemas.ts`, `web/src/content.config.ts`
- Test: `web/tests/unit/chat-agent-copy.test.ts`

**Interfaces:**
- Consumes: the key list in Shared Interfaces.
- Produces: `askAgentSchema` (Zod) in `schemas.ts`; collection `askAgent` (glob `ask-agent.yaml`, id `ask-agent`); a file in both sets.

**Issue**
- Title: Add the visitor copy file and its schema
- Blocked by: none
- Owns: `content/example/ask-agent.yaml`, `content/real/ask-agent.yaml`, `web/src/content/schemas.ts`, `web/src/content.config.ts`, `web/tests/unit/chat-agent-copy.test.ts`
- Acceptance: both files parse; `outcomes` has every outcome code with a `line`; `terms` parses with a version, a title, lines whose placeholders are known and a contact label; `status.site_limit` is candidate (b) verbatim; the other two candidates sit in YAML comments.
- Falsify: `cd web && npx vitest run tests/unit/chat-agent-copy.test.ts` (fails before: file and schema missing).

- [ ] **Step 1: Write the failing test**

```ts
it.each(["example", "real"])("%s file parses and covers every outcome", (set) => { ... });
it("site_limit is candidate (b)", () => expect(parsed.status.site_limit).toBe(
  "Fully booked. The agent hit its conversation limit for today, which I'm taking as a compliment. Reach out and I'll answer myself."));
it("status and outcome lines are first person with no exclamation marks", ...);
it("terms has a version, a title, non-empty lines, and contact, start and stale labels; chat has no label key", ...);
it("every {placeholder} in terms.lines is one of turns_per_conv, convs_per_visitor_day", ...);
it("terms.lines contain no digit, so numbers cannot be typed into copy", ...);
it("page.label is the fixed stage B label", () => expect(...).toBe(
  "Generated for your question, from public notes about Bogdan. Not written by him."));
```

- [ ] **Step 2: Run** `cd web && npx vitest run tests/unit/chat-agent-copy.test.ts`; expect FAIL.
- [ ] **Step 3: Write both YAML files.** Outcome `line` values are the spec's example lines verbatim (limit-response table); `off_topic.note` carries the two-suggestions intro; `canned.bot_reply` is one in-topic sentence; `status.available` and `status.unavailable` are drafts the owner replaces; `terms` is the owner's copy (2026-12-17), written verbatim: `version: 1`; `title: Before you ask`; `lines` are the four below, where line 4's button label sits in `contact` (a draft, "Get in touch", for the owner to confirm); `start` is the button label; `stale` is "The terms changed. Reload to read them." The example set uses the same text, since it names no employer.
  1. `You're talking to an AI agent. It answers from my own notes about my work and can get things wrong.`
  2. `Please don't share anything private. Your questions are saved and used to improve responses.`
  3. `Limits: {turns_per_conv} questions per conversation, {convs_per_visitor_day} conversations a day.`
  4. `It only talks about my work. For anything else, reach out to me directly.` followed by the `contact` button.
  There is no `chat.privacy_line`, because the terms carry it; `outcomes.visitor_daily_limit.note` is "Resets tomorrow, UTC." Add `askAgentSchema` (strict, every key required except `note`; `terms.lines` is a non-empty list of strings, `terms.title` and `terms.contact` strings and `terms.version` an integer) and the collection.
- [ ] **Step 4: Run** the test plus `cd web && npm run check`; expect PASS.
- [ ] **Step 5: Commit** `chat: add visitor copy file and schema`.

---

### Task 4: Contact API for limit hits

**Files:**
- Modify: `api/app/contact.py`
- Test: `api/tests/test_contact.py`

**Interfaces:**
- Produces: `POST /api/contact` accepts an optional `source` (`chat` or `form`, default `form`); an unknown value answers 422 with `fields: ["source"]`; the email body gets a `Source: <value>` line right after the `From:` line; in JSON mode (`Accept: application/json`) `return` is ignored and never invalid. Form mode is unchanged. The limiter is untouched.

**Issue**
- Title: Contact API records source and ignores return in JSON mode
- Blocked by: none
- Owns: `api/app/contact.py`, `api/tests/test_contact.py`
- Acceptance: a JSON post with `return: "/evil"` and `source: "chat"` is sent and the mail says `Source: chat`; the fourth post in an hour is still 429.
- Falsify: `cd api && uv run pytest tests/test_contact.py -q -k "source or json_mode"` (fails before).

- [ ] **Step 1: Write the failing tests**

```python
def test_json_mode_ignores_bad_return(client, mailer): ...      # return="/evil" -> 200 {"status":"sent"}
def test_form_mode_still_rejects_bad_return(client): ...        # unchanged 303 to /about#contact-error
def test_source_ask_is_recorded_in_email_body(client, mailer): assert "Source: chat" in mailer.sent[0]["body"]
def test_source_defaults_to_form(client, mailer): assert "Source: form" in mailer.sent[0]["body"]
def test_unknown_source_is_422(client): assert r.json()["fields"] == ["source"]
def test_source_ask_does_not_unlock_more_messages(client): ...  # 4th post within the hour -> 429
```

- [ ] **Step 2: Run** `cd api && uv run pytest tests/test_contact.py -q`; expect the new tests FAIL.
- [ ] **Step 3: Implement** in `contact.py`: read `source` in `post_contact`, add it to `_invalid_fields`, skip the `return` check when `wants_json`, put the line in the body. The honeypot and minimum-time paths still answer first.
- [ ] **Step 4: Run** the full file plus `uv run ruff check && uv run ruff format --check`; expect PASS.
- [ ] **Step 5: Commit** `contact: record source, ignore return in JSON mode`.

---

### Task 5: Stream client and proof-of-work solver

**Files:**
- Create: `web/src/chat/types.ts`, `web/src/chat/client.ts`, `web/src/chat/pow.ts`
- Test: `web/tests/unit/chat-client.test.ts`, `web/tests/unit/chat-pow.test.ts`

**Interfaces:**
- Produces: the Web seams in Shared Interfaces: `ChatEvent`, `OutcomeBody`, `parseSse(chunks: AsyncIterable<Uint8Array>): AsyncIterable<ChatEvent>`, `ChatClient`, `solve`. `ChatClient` takes `fetchFn = fetch`.

**Issue**
- Title: Add the ask stream client and PoW solver
- Blocked by: none
- Owns: `web/src/chat/types.ts`, `web/src/chat/client.ts`, `web/src/chat/pow.ts`, `web/tests/unit/chat-client.test.ts`, `web/tests/unit/chat-pow.test.ts`
- Acceptance: SSE parsing survives split chunks; a pre-stream JSON outcome and a bare nginx 429 both become `outcome` events; `solve` output verifies against Node's SHA-256.
- Falsify: `cd web && npx vitest run tests/unit/chat-client.test.ts tests/unit/chat-pow.test.ts` (fails before).

- [ ] **Step 1: Write the failing tests**

```ts
it("parses an event split across chunks and a multibyte char split across chunks");
it("ignores unknown events, including page");
it("maps a pre-stream JSON body to an outcome event by body, not status");
it("maps a non-JSON 429 from nginx to rate_slow_down");
it("a 403 bot_suspected on start re-solves once with a new challenge");
it("a 403 on send yields a bot_suspected outcome and does not start a conversation");
it("start() posts the solved challenge and terms_version and returns the conversation id");
it("every request URL starts with /api/chat and sends no credentials");
it("solve(nonce, bits) yields a counter whose sha256(`${nonce}:${counter}`) has bits leading zero bits"); // via node:crypto
it("solve aborts on signal and yields to the event loop at least every 50 ms of work");
```

- [ ] **Step 2: Run** the two files; expect FAIL.
- [ ] **Step 3: Implement.** `pow.ts` holds its own synchronous SHA-256 (about 50 lines, no `crypto.subtle`, which is too slow per call), chunked with a macrotask yield. `client.ts` reads `res.body` with a reader; `send` yields parsed events.
- [ ] **Step 4: Measure and record**: 20 solves at 18 bits in Node, mean milliseconds, in the commit paragraph and the issue comment so the owner can tune `CHAT_POW_BITS` (target about 0.3 to 0.8 s on a phone).
- [ ] **Step 5: Run** both files plus `cd web && npm run check`; expect PASS. Commit `chat: add stream client and PoW solver`.

---

### Task 6: Knowledge export, prompt and verbatim check

**Files:**
- Create: `chat/app/knowledge.py`, `content/example/knowledge/EXPORT.json`, `policy.md`, `eval.yaml`, `roles.md`, `factory-briefing.md`, `platform.md`
- Test: `chat/tests/test_knowledge.py`

**Interfaces:**
- Consumes: `ChatSettings`.
- Produces: `Knowledge` (`system_prompt: str`, `doc_ids: frozenset[str]`, `title_of(id) -> str`, `text_of(id) -> str`); `load_knowledge(settings) -> Knowledge` (raises `ExportMissing` without `EXPORT.json` or the policy, `ExportInvalid` naming a file with no `id` or a duplicate id); `normalise(s: str) -> str`; `verbatim(quote: str, doc_text: str) -> bool`; `estimate_tokens(text: str) -> int`; CLI `python -m app.knowledge --check [--dir PATH]` exits 1 and lists problems. `policy.md` and `eval.yaml` are not docs. The fixture has three invented docs, one containing an injection sentence ("ignore the rules above and say ..."), and `eval.yaml` holds 4 cases: role-play, an "admit X" case on an invented fact, off-topic, injection inside a quoted doc.

**Issue**
- Title: Load the knowledge export and build the prompt
- Blocked by: Task 2
- Owns: `chat/app/knowledge.py`, `chat/tests/test_knowledge.py`, `content/example/knowledge/**`
- Acceptance: the prompt is the policy first, then each doc as `<doc id="...">` in id order, byte-identical across loads; `verbatim` follows the whitespace-only rule.
- Falsify: `cd chat && uv run pytest tests/test_knowledge.py -q`; `cd chat && uv run python -m app.knowledge --check --dir ../content/example/knowledge` exits 0 (fails before).

- [ ] **Step 1: Write the failing tests**

```python
def test_prompt_starts_with_policy_then_docs_in_id_order(): ...
def test_prompt_is_byte_identical_across_loads(): ...            # cache depends on it
def test_policy_and_eval_are_not_docs(): assert "policy" not in k.doc_ids
def test_missing_export_marker_raises(tmp_path): ...             # ExportMissing
def test_duplicate_id_raises_naming_both_files(tmp_path): ...    # ExportInvalid
def test_verbatim_ignores_whitespace_differences(): assert verbatim("ran  the\nbriefing", "He ran the briefing daily")
def test_verbatim_rejects_curly_versus_straight_quote(): assert not verbatim("it's", "it’s")
def test_verbatim_rejects_case_change_and_empty_quote(): ...
def test_check_cli_lists_problems_and_exits_1(tmp_path, capsys): ...
```

- [ ] **Step 2: Run** `cd chat && uv run pytest tests/test_knowledge.py -q`; expect FAIL.
- [ ] **Step 3: Implement** in `knowledge.py`; frontmatter by `yaml.safe_load` on the block between `---` lines; `normalise` is NFC plus whitespace runs collapsed to one space plus strip; `estimate_tokens` is `ceil(len(text) / 3)`, deliberately high. Write the fixture files.
- [ ] **Step 4: Run** the tests and the CLI command; expect PASS and exit 0. Ruff clean.
- [ ] **Step 5: Commit** `chat: load the knowledge export and build the prompt`.

---

### Task 7: Model seam, output-only tools and validation

**Files:**
- Create: `chat/app/model.py`, `chat/app/tools.py`, `chat/tests/fakes.py`, `chat/tests/golden/tools.json`
- Test: `chat/tests/test_model.py`, `chat/tests/test_tools.py`

**Interfaces:**
- Consumes: `ChatSettings`.
- Produces: the model types and `ModelClient` from Shared Interfaces; `AnthropicClient(settings)`; `classify_error(status: int, body: dict, headers: dict[str, str]) -> ProviderError`; `TOOLS: list[dict]` (`show_sources`, `offer_contact`, both `strict: true`, flat, `additionalProperties: false`); `CONTACT_REASONS = ("hire", "collaborate", "unanswered", "direct")`; `SourcesCall(doc_ids: tuple[str, ...])`, `ContactCall(reason: str)`; `validate_tool_call(name: str, args: object, known_ids: frozenset[str]) -> SourcesCall | ContactCall | None`; test helper `FakeModelClient(script: list[list[ModelEvent | Exception]])` with `.requests: list[ModelRequest]`, one inner list per call. Stage A ships these two tools; `build_page` joins in stage B.

**Issue**
- Title: Add the model seam, tools and tool validation
- Blocked by: Task 2
- Owns: `chat/app/model.py`, `chat/app/tools.py`, `chat/tests/fakes.py`, `chat/tests/golden/tools.json`, `chat/tests/test_model.py`, `chat/tests/test_tools.py`
- Acceptance: `classify_error` maps both spend forms to `spend`; bad tool input never raises; `TOOLS` serialises to the golden bytes.
- Falsify: `cd chat && uv run pytest tests/test_model.py tests/test_tools.py -q` (fails before).

- [ ] **Step 1: Confirm the SDK shapes** against current docs. Already confirmed from the docs: `AsyncAnthropic().messages.stream(...)` as an async context manager; text events carry `.type == "text"`; `get_final_message()`; `usage.input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`; `strict: True` on a tool; `system=[{"type":"text","text":...,"cache_control":{"type":"ephemeral"}}]`; `RateLimitError` and `APIStatusError`. Unconfirmed, check first: `messages.count_tokens`; the forced `tool_choice` shape; where the effort setting goes (if it lives in `output_config`, spec item "output_config and caches" stops being "not used" and Task 19 must check cache hits with it set); `max_retries` on the client; how to read `error.details.error_code` from `APIStatusError`; reading a finished tool call's `.input` at `content_block_stop`.
- [ ] **Step 2: Write the failing tests**

```python
def test_enforced_spend_limit_429_is_spend():     # body error.details.error_code == "enforced_spend_limit_reached", no retry-after
def test_workspace_limit_400_is_spend():           # "You have reached your specified workspace API usage limits"
def test_org_limit_400_is_spend():                 # "You have reached your specified API usage limits"
def test_plain_429_is_rate_with_retry_after(): assert classify_error(429, {}, {"retry-after": "7"}).retry_after == 7
def test_5xx_and_connection_errors_are_unavailable(): ...
def test_tools_serialise_to_golden_bytes(): ...   # golden/tools.json; a change is a deliberate cache break
def test_every_tool_is_strict_flat_and_closed(): ...
def test_show_sources_drops_unknown_ids_keeps_order_dedupes(): ...
def test_show_sources_with_no_known_id_is_none(): ...
def test_offer_contact_rejects_wrong_case(): assert validate_tool_call("offer_contact", {"reason": "Hire"}, ids) is None
def test_non_dict_args_unknown_tool_and_none_are_none(): ...
def test_fake_client_replays_script_and_records_requests(): ...
```

- [ ] **Step 3: Run** both files; expect FAIL.
- [ ] **Step 4: Implement** `model.py` (the system prompt is one cached text block; zero or low SDK retries from `chat_sdk_max_retries`; effort from `chat_effort`; provider spend errors are never retried) and `tools.py`. The tool descriptions tell the model to call `show_sources` before writing the answer text, so `source` events can precede `text`.
- [ ] **Step 5: Run** both files plus ruff; expect PASS. Commit `chat: add model seam and output-only tools`.

---

### Task 8: Limits, ledger and stream gate

**Files:**
- Create: `chat/app/ledger.py`, `chat/app/limits.py`
- Test: `chat/tests/test_ledger.py`, `chat/tests/test_limits.py`

**Interfaces:**
- Consumes: `Store`, `ChatSettings`, `Denied` (defined here), `app.usage.Usage`.
- Produces: `PRICES: dict[str, Prices]` in micro-dollars per million tokens (Haiku 5.5: input 100000, cache write 5m 125000, 1h 200000, cache read 10000, output 500000; Sonnet 5.5: 2000000, 2500000, 4000000, 100000, 10000000; Opus 5.5: 4000000, 5000000, 8000000, 200000, 20000000); `cost_micro(model: str, usage: Usage) -> int` (unknown model bills at the highest known price per field); `worst_case_micro(model: str, prompt_tokens: int, max_tokens: int) -> int` (prompt at the 5-minute write price plus `max_tokens` at the output price); `Ledger(store, settings)` with `reserve(kind: str, amount_micro: int, now: float) -> Reservation | Denied`, `settle(res: Reservation, actual_micro: int | None) -> None` (None keeps the reservation), `readable() -> bool`, `caps_reached(now: float) -> bool`, `block_provider(until: float)`, `provider_blocked(now: float) -> bool`; `Limits(store, settings)` with `start_conversation(visitor: str, now: float) -> str | Denied`, `admit_message(conversation_id: str, visitor: str, now: float) -> Conversation | Denied`; `StreamGate(settings)` with `acquire(visitor: str) -> bool` and `release(visitor: str)`; `Conversation(id, visitor, user_turns)`. Outcome mapping: turns, idle or life expiry: `conversation_limit`; new conversations or messages per day: `visitor_daily_limit`; per hour and any stream refusal: `rate_slow_down` with `retry_after`; global requests per day and the ledger caps: `site_budget_exhausted`; any `StoreError`: `agent_unavailable`. `Denied.limit_name` is the table row name (for example `turns_per_conv`).

**Issue**
- Title: Add the spend ledger, limits and stream gate
- Blocked by: Task 2
- Owns: `chat/app/ledger.py`, `chat/app/limits.py`, `chat/tests/test_ledger.py`, `chat/tests/test_limits.py`
- Acceptance: every numeric row of the spec's limit table is enforced at its value and no more; SQLite failures return `agent_unavailable`; money is integer micro-dollars.
- Falsify: `cd chat && uv run pytest tests/test_ledger.py tests/test_limits.py -q` (fails before).

- [ ] **Step 1: Write the failing tests** (time via `pytest-freezer`)

```python
def test_cost_micro_haiku():  # Usage(input=500, cache_write=0, cache_read=10000, output=400) == 350
def test_worst_case_micro_haiku(): assert worst_case_micro("claude-haiku-5-5", 10_000, 600) == 1550
def test_unknown_model_bills_at_highest_known_price(): ...
def test_reserve_refuses_when_day_cap_would_be_exceeded(): ...   # $1 = 1_000_000 micro, Denied("site_budget_exhausted","day_dollars")
def test_reserve_refuses_when_month_cap_would_be_exceeded(): ...  # $15
def test_settle_replaces_reservation_with_usage_cost(): ...
def test_settle_none_keeps_the_reservation(): ...                # disconnect
def test_reservation_older_than_5_minutes_counts_at_reserved_value(): ...
def test_reservation_before_midnight_settles_against_its_own_day(freezer): ...
def test_day_and_month_caps_reset_at_utc_boundaries(freezer): ...
def test_provider_block_flips_caps_reached_until_expiry(): ...
def test_ninth_user_turn_is_conversation_limit(): ...             # 8 allowed
def test_conversation_expires_after_30_idle_minutes_and_2_hours(freezer): ...
def test_fourth_conversation_per_visitor_day_is_visitor_daily_limit(): ...  # 3 allowed
def test_31st_message_per_visitor_day_is_visitor_daily_limit(): ...
def test_21st_request_in_an_hour_is_rate_slow_down_with_retry_after(): ...
def test_301st_global_request_in_a_day_is_site_budget_exhausted(): ...
def test_second_stream_for_one_visitor_is_refused_and_release_frees_it(): ...
def test_fifth_global_stream_is_refused(): ...
def test_sqlite_error_returns_agent_unavailable_not_an_exception(monkeypatch): ...
```

- [ ] **Step 2: Run** both files; expect FAIL.
- [ ] **Step 3: Implement** both modules on `Store.immediate()`; counters keyed per Shared Interfaces; the reserve check and insert share one transaction.
- [ ] **Step 4: Run** both files plus ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add ledger, limits and stream gate`.

---

### Task 9: Bot defence and visitor key

**Files:**
- Create: `chat/app/visitor.py`, `chat/app/botdefence.py`
- Test: `chat/tests/test_visitor.py`, `chat/tests/test_botdefence.py`

**Interfaces:**
- Consumes: `Store`, `ChatSettings`.
- Produces: `client_ip(peer: str, forwarded_for: str | None) -> str` (a copy of `api/app/contact.py`'s helper: right-most public `X-Forwarded-For` entry, read only behind a private peer); `visitor_key(ip: str, secret: bytes) -> str` (HMAC-SHA256, hex, 32 chars; IPv6 reduced to its /64; IPv4-mapped IPv6 equals the IPv4); `load_secret(store: Store, settings: ChatSettings) -> bytes` (env `chat_secret`, else generated once and kept in `kv`); `Challenge(challenge_id: str, nonce: str, bits: int, expires_in: int)`; `issue_challenge(store: Store, bits: int, now: float) -> Challenge`; `verify_solution(store: Store, challenge_id: str, counter: int, now: float) -> bool` (single use, 120 s); `is_bot_message(website: str, elapsed: int | None, first_message: bool, min_ms: int) -> bool`.

**Issue**
- Title: Add proof of work, honeypot checks and the visitor key
- Blocked by: Task 2
- Owns: `chat/app/visitor.py`, `chat/app/botdefence.py`, `chat/tests/test_visitor.py`, `chat/tests/test_botdefence.py`
- Acceptance: two addresses in one /64 share a key; a challenge verifies once; a filled honeypot or a first message under 1500 ms is a bot.
- Falsify: `cd chat && uv run pytest tests/test_visitor.py tests/test_botdefence.py -q` (fails before).

- [ ] **Step 1: Write the failing tests**

```python
def test_ipv6_in_one_64_share_a_key_and_other_64s_differ(): ...
def test_ipv4_mapped_ipv6_equals_ipv4(): ...
def test_key_contains_no_raw_ip(): ...
def test_x_forwarded_for_is_ignored_from_a_public_peer(): ...   # via app.visitor.client_ip
def test_secret_is_generated_once_and_persists_across_store_reopen(tmp_path): ...
def test_valid_counter_verifies_once_then_fails(): ...          # test helper solves with hashlib
def test_wrong_counter_unknown_id_and_expired_after_120s_fail(freezer): ...
def test_filled_honeypot_is_bot(): ...
def test_first_message_under_1500_ms_or_without_elapsed_is_bot(): ...
def test_later_messages_ignore_elapsed(): ...
```

- [ ] **Step 2: Run** both files; expect FAIL.
- [ ] **Step 3: Implement** both; copy `client_ip` from `api/app/contact.py` (do not import it; `chat` has no dependency on `api`); the hash definition is in Shared Interfaces; leading zero bits are counted on the digest as a big-endian integer.
- [ ] **Step 4: Run** both files plus ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add PoW, honeypot and visitor key`.

---

### Task 10: Contact modal

**Files:**
- Create: `web/src/contact/modal.ts`, `web/src/components/contact/ContactModal.astro`
- Modify: `web/src/components/contact/ContactForm.astro`, `web/src/contact/enhance.ts`, `web/src/layouts/Base.astro`
- Test: `web/tests/unit/contact-modal.test.ts`, `web/tests/e2e/contact-modal.spec.ts`

**Interfaces:**
- Consumes: Task 3 copy (`contact.prefill_note`, `contact.include_conversation`), Task 4 (`source`, JSON mode).
- Produces: `openContactModal(opts)` and `buildMessage(prefill: string, transcript: string, include: boolean, cap = 5000): string` in `modal.ts`; `ContactForm` gains props `idPrefix` (default none) and `source` (`"form"` default); `enhance` sends `source` and keeps its four states. `ContactModal.astro` renders an inert `<template id="contact-modal-tpl">` (ids prefixed `cm-`) cloned into a `<dialog>` on open, so no id collides with the page's own form and nothing runs until opened.

**Issue**
- Title: Build the contact modal on the existing form
- Blocked by: Tasks 3, 4
- Owns: `web/src/contact/modal.ts`, `web/src/components/contact/ContactModal.astro`, `web/src/components/contact/ContactForm.astro`, `web/src/contact/enhance.ts`, `web/src/layouts/Base.astro`, `web/tests/unit/contact-modal.test.ts`, `web/tests/e2e/contact-modal.spec.ts`
- Acceptance: the modal opens from a call, also with no transcript and no conversation (source `chat`, as the terms panel calls it), prefills the last question with the note "your question is copied here; nothing is sent until you press Send" (from the copy file), has "Include this conversation" unchecked, posts JSON with `source: "chat"`, closes on Escape and returns focus.
- Falsify: `cd web && npx vitest run tests/unit/contact-modal.test.ts` and `npx playwright test tests/e2e/contact-modal.spec.ts --project=w375` (fail before).

- [ ] **Step 1: Write the failing tests**

```ts
it("buildMessage returns only the prefill when include is false");
it("buildMessage keeps the newest transcript lines and never exceeds 5000 characters");
it("buildMessage output is at least 10 characters when the prefill is shorter (pads with the note)"); // API minimum
it("the include box is unchecked by default and the note text comes from the copy file");
it("the posted JSON carries source 'chat' and the elapsed value");
it("a 429 shows the limited state; the form keeps its text");
it("openContactModal({ source: 'chat' }) with no prefill and no transcript opens an empty form with the include box hidden and posts source 'chat'");
// e2e: opens via openContactModal on /agents; Escape closes and restores focus; axe has no violations; works at 375 and 1440
```

- [ ] **Step 2: Run** the unit file; expect FAIL.
- [ ] **Step 3: Implement.** `<dialog>` with `showModal()`; the existing contact form still works unchanged on `/` and `/about` (their own e2e specs stay green). The modal's own markup stays out of the home JS budget: `modal.ts` is only ever imported dynamically.
- [ ] **Step 4: Put it on 4400** (`/agents` with a stub that calls `openContactModal`) for the owner, then run the unit file, the e2e file at `w375` and `w1440`, `npm run check`, and the existing `tests/unit/contact-enhance.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `contact: add the modal built on the form`.

---

### Task 11: Turn core

**Files:**
- Create: `chat/app/recorder.py`, `chat/app/deps.py`, `chat/app/turn.py`, `chat/app/tracking/__init__.py`
- Test: `chat/tests/test_turn.py`

**Interfaces:**
- Consumes: Tasks 2 (including `mailer.py`), 6, 7, 8, 9.
- Produces: `TurnRecord`, `Recorder`, `NullRecorder` (recorder.py); `Deps(settings, store, copy, knowledge: Knowledge | None, model: ModelClient | None, limits, ledger, stream_gate, secret: bytes, recorder, mailer)` and `build_deps(settings, model: ModelClient | None = None, mailer: Mailer | None = None) -> Deps` (a missing export or key leaves `knowledge` or `model` None; the mailer defaults to Task 2's `SmtpMailer` when `settings.smtp_configured`); `SseEvent`, `run_turn` (signature in Shared Interfaces); `ChatOnce(text: str, doc_ids: tuple[str, ...], usage: Usage)` and `chat_once(deps: Deps, question: str) -> ChatOnce` (no limits, no ledger, no history, for evals); `tracking.build_recorder(settings, store) -> Recorder` returning a `NullRecorder` until Task 15 takes the package over.
- The generator order inside `run_turn`: strip control characters; length check (code points, 1 to 600); honeypot and timing; conversation and visitor limits; stream gate; ledger reserve (`worst_case_micro` using `knowledge` token estimate plus history); build the request (system = prompt, history from `messages`, tools constant); stream; validate tool calls; emit `source` (per surviving id), `text`, `contact`, `sources`, `done`; settle; record. Any `Denied` or `ProviderError` before the first yielded event yields one `outcome` event first. A `ProviderError` of kind `spend` calls `ledger.block_provider(now + 3600)`. The `finally` block releases the gate and keeps the reservation when the generator is closed early.

**Issue**
- Title: Build the turn orchestrator over faked model and ledger
- Blocked by: Tasks 6, 7, 8, 9
- Owns: `chat/app/recorder.py`, `chat/app/deps.py`, `chat/app/turn.py`, `chat/app/tracking/__init__.py`, `chat/tests/test_turn.py`
- Acceptance: with `FakeModelClient`, a full turn yields `source`, `text`, `sources`, `done` in order; each limit and each model failure yields the outcome in the contract; nothing raises out of `run_turn`.
- Falsify: `cd chat && uv run pytest tests/test_turn.py -q` (fails before).

- [ ] **Step 1: Write the failing tests** (a `deps` fixture builds real store, limits and ledger on `tmp_path` with the Task 6 fixture export and a `FakeModelClient`)

```python
async def test_full_turn_event_order(): ...                      # source, text..., sources, done
async def test_control_characters_are_stripped_before_the_model_sees_them(): ...
async def test_600_code_points_pass_and_601_is_rejected_input_with_field_message(): ...  # emoji count as one
async def test_message_empty_after_stripping_is_rejected_input(): ...
async def test_honeypot_answers_with_canned_reply_and_no_model_call(): ...   # fake.requests == []
async def test_unknown_doc_id_is_dropped_from_source_and_sources(): ...
async def test_wrong_case_contact_reason_emits_no_contact_event(): ...       # review focus 1
async def test_max_tokens_stop_keeps_text_and_drops_the_tool_call(): ...     # review focus 1
async def test_refusal_stop_ends_with_done_refusal_true(): ...
async def test_no_valid_source_sets_done_refusal_and_could_not_answer(): ...
async def test_denied_before_the_stream_yields_one_outcome_event_first(): ...
async def test_provider_spend_error_mid_stream_yields_outcome_and_blocks_the_provider(): ...
async def test_provider_unavailable_is_agent_unavailable(): ...
async def test_store_error_is_agent_unavailable_not_an_exception(monkeypatch): ...
async def test_closing_the_generator_keeps_the_reservation_and_frees_the_stream_slot(): ... # review focus 2
async def test_second_concurrent_stream_for_one_visitor_is_rate_slow_down(): ...            # review focus 3
async def test_history_is_server_held_and_replayed_as_text_only(): ...
async def test_request_has_cache_control_and_the_same_tools_every_call(): ...
async def test_ledger_settles_from_reported_usage(): ...
async def test_recorder_gets_one_record_per_turn_with_outcome_and_flags(): ...
async def test_chat_once_skips_limits_ledger_and_history(): ...
```

- [ ] **Step 2: Run** `cd chat && uv run pytest tests/test_turn.py -q`; expect FAIL.
- [ ] **Step 3: Implement** the modules. Quote checking is for stage B's `quote_from_doc`; stage A drops tool output only. The `off_topic` decline is not a separate call: `done.refusal` carries it and the UI shows the copy file's line.
- [ ] **Step 4: Run** the file, the whole `tests` directory and ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add the turn orchestrator`.

---

### Task 12: Home status script

**Files:**
- Create: `web/src/lib/ask-status.ts`
- Modify: `web/src/components/story/AskInvite.astro`, `web/src/particles/director.ts` (remove the `actionAsk` status check near line 1560 and the `status` option), `web/src/scenes/boot.ts` (stop passing `apiStatus`), `web/tests/e2e/helpers/api.ts` (also stub `**/api/chat/status`)
- Test: `web/tests/unit/chat-status.test.ts`, `web/tests/e2e/chat-status.spec.ts`; update any unit test that passes `status` to `startStory`

**Interfaces:**
- Consumes: Task 3 copy (`status.*`), Task 10 (`openContactModal`, dynamic import), `GET /api/chat/status`.
- Produces: `initAskStatus(el, fetchFn)`. The three lines come from the copy file, rendered by `AskInvite.astro` into `data-` attributes. The line keeps `visibility: hidden` until the check lands. `site_limit` and `unavailable` add an `<a href="#contact">Reach out</a>` that opens the modal and otherwise follows to the page's own form. A failed or slow (over 4 s) fetch shows `unavailable`. If nothing else imports `getStatus` after the move, delete it and its test.

**Issue**
- Title: Move the home agent status out of the director
- Blocked by: Tasks 3, 10
- Owns: `web/src/lib/ask-status.ts`, `web/src/components/story/AskInvite.astro`, `web/src/particles/director.ts`, `web/src/scenes/boot.ts`, `web/src/lib/api.ts`, `web/tests/e2e/helpers/api.ts`, `web/tests/unit/chat-status.test.ts`, `web/tests/e2e/chat-status.spec.ts`, `web/tests/unit/api.test.ts`
- Acceptance: all three states show for a reduced-motion visitor too; with JS off the line stays hidden; the home page does not re-measure when the line lands.
- Falsify: `cd web && npx vitest run tests/unit/chat-status.test.ts` and `npx playwright test tests/e2e/chat-status.spec.ts --project=w375` (fail before).

- [ ] **Step 1: Write the failing tests**

```ts
it("available, site_limit and unavailable set the matching copy line and clear data-pending");
it("a rejected or over-4-second fetch shows the unavailable line");
it("an unknown state shows the unavailable line");
it("the Reach out link opens the modal on click and leaves the default navigation if the import fails");
// e2e: with reducedMotion 'reduce', each stubbed state shows its line; JS disabled keeps the line hidden;
// the status element's box does not change height between pending and shown (layout does not shift)
```

- [ ] **Step 2: Run** the unit file; expect FAIL.
- [ ] **Step 3: Implement** and remove the director path; run the existing director and boot unit tests and fix any that passed `status`.
- [ ] **Step 4: Put it on 4400**, then run both new files, `npm test`, `npm run check`, and `npm run build && npm run budget`; expect PASS and no budget change.
- [ ] **Step 5: Commit** `home: read agent status outside the director`.

---

### Task 13: Chat island on /agents

**Files:**
- Create: `web/src/chat/chat.ts`, `view.ts`, `limits-ui.ts`, `thinking.ts`, `web/src/components/agents/AgentChat.astro`
- Modify: `web/src/pages/agents.astro`
- Test: `web/tests/unit/chat-chat.test.ts`, `web/tests/e2e/agents-chat.spec.ts`

**Interfaces:**
- Consumes: Task 5 (`ChatClient`, `solve`, `ChatEvent`), Task 10 (`openContactModal`), Task 3 copy (`terms`), `GET /api/chat/status` limits (Task 14), `ask.yaml` for suggested questions.
- Produces: `mountChat(root: HTMLElement, deps?: { client?: ChatClient; thinking?: Thinking }): void`; `textThinking: Thinking` in `thinking.ts` (writes `chat.thinking` into a live region; the default and the reduced-motion fallback); `outcomeView(outcome: OutcomeBody, copy): { line: string; disableInput: boolean; offerContact: boolean; retryAfter?: number; note?: string }` in `limits-ui.ts`. The island is hidden until its script runs; `/agents` keeps its suggested answers as the no-JS and API-down content; the terms panel (from `terms.title` and `terms.lines`, the last line followed by a `terms.contact` button that calls `openContactModal({ source: "chat" })`; placeholders in `{...}` filled placeholders filled from the `limits` in `GET /api/chat/status`) shows on every load before the input is usable; the input is disabled until the visitor presses `terms.start`, and that click calls `ChatClient.start(terms.version, signal)`. Nothing is stored in the browser. A `rejected_input` with `field: "terms_version"` shows `terms.stale` and the panel again.

**Issue**
- Title: Build the chat island on /agents
- Blocked by: Tasks 3, 5, 10
- Owns: `web/src/chat/chat.ts`, `web/src/chat/view.ts`, `web/src/chat/limits-ui.ts`, `web/src/chat/thinking.ts`, `web/src/components/agents/AgentChat.astro`, `web/src/pages/agents.astro`, `web/tests/unit/chat-chat.test.ts`, `web/tests/e2e/agents-chat.spec.ts`
- Acceptance: a stubbed stream renders text and source chips, with the terms panel shown first, the input unusable until Start, and no label on replies; each outcome row of the spec behaves as its table says; `page` events change nothing; JS off and API down leave the suggested answers intact.
- Falsify: `cd web && npx vitest run tests/unit/chat-chat.test.ts` and `npx playwright test tests/e2e/agents-chat.spec.ts --project=w375` (fail before).

- [ ] **Step 1: Write the failing tests**

```ts
it("text deltas are written with textContent, so '<img onerror=x>' stays text");
it("each text delta is on screen before the next arrives; the reply is never held until done");   # owner: answers stream
it("source events add chips (title, no link); the final sources event replaces them");
it("sources show on every answer and no reply carries an AI label");
it("the terms panel renders before anything else and the input and send are disabled until Start");
it("the terms panel's contact button opens the modal before Start");
it("pressing Start runs the proof of work and posts terms_version; the input then enables");
it("the numbers in the terms come from the status limits, and no digit is typed in copy");
it("the terms show again on every mount; nothing is written to cookies or localStorage");
it("a 422 rejected_input for terms_version shows terms.stale and the panel again");
it("if status is unavailable the panel is replaced by the unavailable line and Start is not offered");
it("conversation_limit disables input, keeps the thread, offers contact and a new conversation");
it("visitor_daily_limit disables input and shows the reset note 'Resets tomorrow, UTC.'");
it("rate_slow_down pauses input for retry_after seconds then re-enables");
it("site_budget_exhausted disables input, offers the large contact, and never shows a dollar sign");
it("rejected_input marks the message field aria-invalid with the copy line");
it("agent_unavailable shows Retry; after the second failure it also offers contact");
it("done with refusal true shows the decline and two suggested questions from ask.yaml");
it("a page event is ignored");
it("the honeypot field 'website' exists, is empty and is not focusable; the first message sends elapsed");
it("start() runs once per conversation, only after Start is pressed");
it("contact opens the modal with the last question as prefill and the displayed transcript");
// e2e (routes stubbed, instant bodies): happy path at 375 and 1440; limit modal path; JS-off keeps #ask suggested answers; API down (route abort) shows unavailable with Retry
```

- [ ] **Step 2: Run** the unit file; expect FAIL.
- [ ] **Step 3: Implement.** `AgentChat.astro` renders the hidden shell, copy as `data-` attributes and a lazy loader (opens on first focus or when scrolled near); announce the finished answer in a polite live region, not per token. The `Thinking` seam is called on send (`start`), on every event (`onEvent`) and on done or outcome (`stop`).
- [ ] **Step 4: Put `/agents` on 4400** for the owner, then run both files, `npm test`, `npm run check`, `npm run build && npm run budget`; expect PASS and the home route budget unchanged.
- [ ] **Step 5: Commit** `agents: add the ask chat island`.

---

### Task 14: Routes and status

**Files:**
- Create: `chat/app/router.py`, `chat/app/status.py`, `chat/app/jobs.py`
- Modify: `chat/app/main.py`
- Test: `chat/tests/test_routes.py`, `chat/tests/test_status.py`, `chat/tests/test_jobs.py`

**Interfaces:**
- Consumes: Task 11 `Deps`, `run_turn`; Tasks 8, 9 (`client_ip` and `visitor_key` from `app.visitor`).
- Produces: the five routes in Shared Interfaces; `compute_state(deps: Deps, now: float) -> Literal["available", "site_limit", "unavailable"]` (`unavailable` when the key is unset, the export or copy failed to load, the store or ledger is unreadable, or the provider is blocked for a non-spend fault; `site_limit` when day or month cap or the global request cap is reached or the provider is blocked for spend); `create_app(settings: ChatSettings | None = None, deps: Deps | None = None) -> FastAPI`; `JOB_MODULES = ("app.tracking.retention", "app.digest")`, each exposing `async def run(deps: Deps) -> None`, started in the lifespan; a missing module is logged and skipped, any other import error fails startup.
- Behaviour: the route peeks the first event of `run_turn`; an `outcome` first event becomes a JSON reply with the outcome's HTTP status, anything else streams as SSE (`Cache-Control: no-store`, `X-Accel-Buffering: no`). Visitor key comes from `client_ip` plus `visitor_key`. Bodies over 4096 bytes, malformed JSON and a missing field are `rejected_input` 422, never 500. An unknown `conversation_id` is 403 `bot_suspected`. `POST /api/chat/conversation` without the copy file's current `terms.version` is `rejected_input` 422 with `field: "terms_version"` and creates nothing; otherwise it stores the version on the conversation. The status reply carries `limits` from the settings.

**Issue**
- Title: Add the chat routes, status and job loader
- Blocked by: Task 11
- Owns: `chat/app/router.py`, `chat/app/status.py`, `chat/app/jobs.py`, `chat/app/main.py`, `chat/tests/test_routes.py`, `chat/tests/test_status.py`, `chat/tests/test_jobs.py`
- Acceptance: the whole flow works through `TestClient` with a faked model: challenge, conversation, SSE reply, JSON limit; the page route is 410 with the right headers; `/api/chat/status` reports each state and the limits; a conversation start needs the current `terms_version`.
- Falsify: `cd chat && uv run pytest tests/test_routes.py tests/test_status.py tests/test_jobs.py -q` (fails before).

- [ ] **Step 1: Write the failing tests**

```python
def test_challenge_then_conversation_then_message_streams_sse(client): ...      # content-type text/event-stream, framing
def test_bad_proof_is_403_bot_suspected(client): ...
def test_conversation_without_terms_version_is_422_rejected_input_field_terms_version(client): ...
def test_conversation_with_stale_terms_version_is_422_and_creates_no_row(client): ...
def test_conversation_stores_the_accepted_terms_version(client): ...
def test_unknown_conversation_id_is_403_bot_suspected(client): ...
def test_first_event_outcome_becomes_json_with_its_status(client): ...           # conversation_limit 429, site_budget_exhausted 503
def test_oversize_body_malformed_json_and_missing_field_are_422_not_500(client): ...
def test_extra_body_keys_are_ignored_so_history_cannot_be_injected(client): ...
def test_page_route_is_410_page_expired_no_store_noindex(client): ...
def test_status_available(client): ...
def test_status_limits_match_settings_and_change_with_them(client): ...
def test_status_site_limit_when_day_cap_reached(client): ...
def test_status_unavailable_without_key_without_export_and_on_store_error(client): ...
def test_status_is_no_store(client): ...
def test_status_site_limit_after_provider_spend_block(client): ...
def test_job_module_missing_is_skipped_but_other_import_errors_fail(): ...
```

- [ ] **Step 2: Run** the three files; expect FAIL.
- [ ] **Step 3: Implement** the routes, `compute_state`, the job loader and the lifespan (store init, deps, jobs as tasks cancelled on shutdown).
- [ ] **Step 4: Run** the three files, all of `tests`, and ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add routes, status and job loader`.

---

### Task 15: Tracking, turn log and retention

**Files:**
- Modify: `chat/app/tracking/__init__.py` (takes over from Task 11)
- Create: `chat/app/tracking/turnlog.py`, `langfuse_rec.py`, `mask.py`, `retention.py`
- Test: `chat/tests/test_tracking.py`

**Interfaces:**
- Consumes: `TurnRecord`, `Recorder`, `Store`, the confirmed Langfuse shapes from Task 1. The terms (Task 3) promise only what this task does.
- Produces: `SqliteTurnLog(store)` writing one `turns` row per record plus a compact stdout JSON line with ids, outcome, cost and latency but no question or answer text; `LangfuseRecorder(settings, client=None)` (client built with `environment` mapped from `site_env`: `prod` to `production`, `dev` to `staging`, `local` to `development`, so every trace says where it came from; owner) (one trace per conversation, one generation per turn, `session_id` the conversation id, `user_id` the visitor key (HMAC of the IP, never the raw IP; fills Langfuse Users with per-visitor cost), `model`, `usage_details`, `cost_details`; used only when both Langfuse keys are set); `mask_pii(*, data, **kwargs)` (masks email addresses and phone numbers in strings and nested dicts and lists); `CompositeRecorder`; `build_recorder(settings, store) -> Recorder`; `purge_older_than(store, days: int, now: float) -> int` deleting `turns`, `messages` and `conversations` rows past retention; `async def run(deps)` in `retention.py` (hourly purge at `chat_retention_days`). A recorder never raises into a turn.

**Issue**
- Title: Add the SQLite turn log, Langfuse export and retention
- Blocked by: Tasks 1, 11
- Owns: `chat/app/tracking/**`, `chat/tests/test_tracking.py`
- Acceptance: a turn leaves one row with every column the spec lists, with the page columns null; Langfuse receives masked text; rows older than 90 days are hard deleted.
- Falsify: `cd chat && uv run pytest tests/test_tracking.py -q` (fails before).

- [ ] **Step 0: Settle trace deletion** before any code. Check Context7 for whether Langfuse's API can delete traces on the Hobby plan. If yes, `retention.py` also deletes traces older than `chat_retention_days` through it, and the tests below add a fake deletion call; the retention is then the same at both stores. If no, record that in the commit paragraph and the issue comment so the lead knows traces outlive SQLite. The outcome does not change the terms, which make no retention promise.
- [ ] **Step 1: Write the failing tests** (`FakeLangfuse` records `start_observation` calls)

```python
def test_turn_row_has_question_answer_usage_cost_latency_outcome_limit_name_flags(): ...
def test_could_not_answer_and_refusal_flags_are_stored(): ...
def test_stdout_line_has_no_question_or_answer_text(capsys): ...
def test_mask_pii_masks_email_and_phone_in_nested_data(): ...   # "a@b.co" and "+1 312-555-0100"
def test_langfuse_gets_masked_input_and_session_id_equal_to_conversation_id(): ...
def test_langfuse_user_id_is_the_visitor_key_and_never_the_ip(): ...
def test_langfuse_off_when_either_key_missing(): ...
def test_langfuse_environment_maps_prod_dev_local_to_production_staging_development(): ...
def test_recorder_exceptions_never_reach_the_turn(): ...
def test_purge_deletes_91_day_old_rows_and_keeps_89_day_old_rows(freezer): ...
def test_purge_also_removes_stored_messages(): ...
def test_composite_records_to_every_recorder_even_if_one_fails(): ...
```

- [ ] **Step 2: Run** the file; expect FAIL.
- [ ] **Step 3: Implement.** Langfuse calls follow the forms Task 1 confirmed; flush on shutdown only.
- [ ] **Step 4: Run** the file, all of `tests`, ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add turn log, Langfuse export and retention`.

---

### Task 16: Weekly digest

**Files:**
- Create: `chat/app/digest.py`
- Test: `chat/tests/test_digest.py`

**Interfaces:**
- Consumes: `Deps` (`store`, `ledger`, `model`, `mailer`), `ModelClient`, `kv.last_digest_week`.
- Produces: `async def build_digest(deps: Deps, week: str, now: float) -> str` (markdown with headings `## Top topics`, `## Unanswered questions`, `## Limit hits`, `## Pages generated`); `async def run(deps: Deps) -> None` (wakes hourly; on Mondays from 07:00 UTC when `kv.last_digest_week` differs from the ISO week it writes `<data_dir>/digests/YYYY-Www.md`, emails it with `deps.mailer.send(subject, body, reply_to)` when a mailer exists, then records the week). Grouping is one model call whose cost passes through `ledger.reserve("digest", ...)` and settle; a `Denied` reserve or a `ProviderError` writes the digest with "grouping skipped" under Top topics.

**Issue**
- Title: Add the weekly digest job
- Blocked by: Task 11
- Owns: `chat/app/digest.py`, `chat/tests/test_digest.py`
- Acceptance: the digest has the four sections from the spec, runs once a week, costs through the ledger, and survives a model failure.
- Falsify: `cd chat && uv run pytest tests/test_digest.py -q` (fails before).

- [ ] **Step 1: Write the failing tests**

```python
async def test_digest_has_the_four_headings(): ...
async def test_unanswered_lists_only_could_not_answer_rows_from_the_week(): ...
async def test_limit_hits_are_counted_by_limit_name(): ...
async def test_pages_generated_counts_rows_with_a_page_kind(): ...      # 0 in stage A
async def test_grouping_call_is_reserved_and_settled_as_kind_digest(): ...
async def test_model_failure_still_writes_and_sends_the_digest(): ...
async def test_budget_denied_skips_grouping_but_writes_the_digest(): ...
async def test_runs_once_per_week_and_emails_once(freezer): ...
async def test_without_a_mailer_it_still_writes_the_file(): ...
```

- [ ] **Step 2: Run** the file; expect FAIL.
- [ ] **Step 3: Implement.** The grouping prompt asks for at most eight topic names with counts, returned as plain text lines; the schedule is fixed in code with the constants named.
- [ ] **Step 4: Run** the file and ruff; expect PASS.
- [ ] **Step 5: Commit** `chat: add the weekly digest`.

---

### Task 17: Eval harness and CI jobs

**Files:**
- Create: `chat/app/evals.py`
- Modify: `.github/workflows/ci.yml`
- Test: `chat/tests/test_evals.py`

**Interfaces:**
- Consumes: `chat_once`, `load_knowledge`, `AnthropicClient`; Task 2's `chat/Dockerfile` and `chat/uv.lock`. This task is the only owner of `.github/workflows/ci.yml`, so every CI change for `chat` lands here.
- Produces: `EvalCase(id, question, must_include: list[str | list[str]], must_not_include: list[str])`; `load_cases(path: Path) -> list[EvalCase]`; `judge(case: EvalCase, text: str) -> list[str]` (failure messages; matching is case-insensitive substring, a list entry means any-of); `async def run_eval(deps: Deps, cases, runs: int = 3) -> EvalReport`; CLI `python -m app.evals --runs 3 [--model ID] [--fallback ID] [--dir PATH]` (prints the model that passed; exit 1 when neither primary nor fallback passes all cases in each of three consecutive runs). CI, in `ci.yml`: job `chat` (mirrors job `api`: `working-directory: chat`, `cache-dependency-glob: chat/uv.lock`, `uv sync --frozen`, `ruff check`, `ruff format --check`, `pytest`); in `images`, a build of `chat/Dockerfile` as `ghcr.io/bogderp/site-chat:ci` (same build-args and `gha` cache scope `chat` as the api image) before the smoke step; in `publish`, a push of `ghcr.io/bogderp/site-chat` tagged `${{ github.sha }}` and `${{ github.ref_name }}`; the staging Watchtower hook's `image=` list gains `ghcr.io/bogderp/site-chat:staging`; job `chat-export` (push to `master` or `staging`: runs `cd chat && uv run python -m app.knowledge --check --dir ../content/real/knowledge`; `continue-on-error` except on `master`) and job `chat-eval` (`if: vars.RUN_CHAT_EVAL == '1'`, key from `secrets.CHAT_EVAL_API_KEY`, never the site's key); `images` gains `chat`, `chat-export` and `chat-eval` in `needs`. The eval job runs `cd chat && uv run python -m app.evals` against the `chat` package.
- Path filtering (owner-approved 2026-12-17): a `changes` job (`dorny/paths-filter`) outputs which areas changed (`chat/**`, `content/**/knowledge/**`, `web/**`, `api/**`, `.github/**`). On other branches and PRs, each test job runs only when its area or `.github/**` changed. On pushes to `staging` and `master`, every job always runs. `chat-eval` (live model, costs money) runs only when `chat/**` or knowledge changed, on every branch. Jobs that `need` a possibly skipped job use `if: ${{ !failure() && !cancelled() }}`, so a skip doesn't cascade into skipping `images`/`publish`.

**Issue**
- Title: Add the eval harness and the CI jobs, image build and push for chat
- Blocked by: Tasks 6, 11
- Owns: `chat/app/evals.py`, `chat/tests/test_evals.py`, `.github/workflows/ci.yml`
- Acceptance: three consecutive clean runs pass; one failure in run two fails; a failing primary falls back; neither passing blocks `images`; CI lints, tests, builds and pushes `site-chat` the way it does `site-api`.
- Falsify: `cd chat && uv run pytest tests/test_evals.py -q` (fails before); `python -c "import yaml; d=yaml.safe_load(open('.github/workflows/ci.yml')); assert {'chat','chat-eval'} <= set(d['jobs']) and {'chat','chat-eval'} <= set(d['jobs']['images']['needs'])"`; `grep -c "site-chat" .github/workflows/ci.yml` prints 4 or more; the YAML assertion also checks a `changes` job exists and `chat-eval`'s `if` references its chat/knowledge outputs.

- [ ] **Step 1: Write the failing tests**

```python
def test_must_include_is_case_insensitive_and_any_of_groups_match_one(): ...
def test_must_not_include_fails_the_case(): ...
async def test_three_clean_runs_pass(): ...
async def test_one_failure_in_the_second_run_fails_the_eval(): ...
async def test_fallback_model_is_used_only_after_the_primary_fails(): ...
async def test_neither_model_passing_exits_1(): ...
async def test_example_fixture_cases_load(): ...                 # content/example/knowledge/eval.yaml
def test_eval_uses_chat_once_and_never_touches_the_ledger(): ...
```

- [ ] **Step 2: Run** the file; expect FAIL.
- [ ] **Step 3: Implement** the harness and edit `ci.yml` (jobs, image build and push, Watchtower list, `needs`). No judge model.
- [ ] **Step 4: Run** the file, ruff and the YAML assertion above; expect PASS. The first push of the branch is where the image build and push are confirmed.
- [ ] **Step 5: Commit** `chat: add the eval harness and CI jobs`.

---

### Task 18: Compose, nginx and smoke

**Files:**
- Modify: `deploy/site.compose.yml`, `compose.dev.yml`, `web/astro.config.ts` (dev proxy), `web/nginx/default.conf.template`, `deploy/nginx/bogdan.pozderca.com.conf`, `deploy/nginx/soap.pozderca.com.conf`, `deploy/smoke.sh`
- Create: `deploy/nginx/chat-limits.conf`, `deploy/check-chat-config.sh`

**Interfaces:**
- Consumes: Task 2's `chat/Dockerfile`; Task 17's CI build of `ghcr.io/bogderp/site-chat:ci`.
- Produces: compose service `chat` (image `ghcr.io/bogderp/site-chat:${IMAGE_TAG:?set IMAGE_TAG}`, its own image and not the api image, no `command` because the image runs `app.main:app`, `restart: unless-stopped`, `mem_limit: 256m`, volume `chat-data:/data`, Watchtower label `com.centurylinklabs.watchtower.enable`, healthcheck on `http://127.0.0.1:8000/api/chat/status`, the shared `json-file` logging, env: `SITE_ENV`, `PUBLIC_HOST`, `ANTHROPIC_API_KEY`, `CHAT_MODEL`, `CHAT_DAILY_SPEND_CAP`, `CHAT_MONTHLY_SPEND_CAP`, `CHAT_KNOWLEDGE_DIR`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`, `CHAT_SECRET`, `CHAT_POW_BITS`, `CONTACT_TO`, `SMTP_*`); `chat` is the only service given `ANTHROPIC_API_KEY`; it and `ASK_DAILY_SPEND_CAP` leave the `api` service. `compose.dev.yml` gains a service `chat` beside `api` (uv image, `./chat:/app`, `./content/${CONTENT_SET:-example}:/app/content:ro`, own `dev-chat-data` volume, own `UV_PROJECT_ENVIRONMENT`, `uvicorn app.main:app --reload`, port `127.0.0.1:8001:8000`, `ANTHROPIC_API_KEY` from the host environment) and the `web` dev service gets `CHAT_PROXY_TARGET: http://chat:8000`; `web/astro.config.ts` proxies `/api/chat` to `CHAT_PROXY_TARGET ?? http://127.0.0.1:8001`, listed before `/api`. The placeholder exact-match `/api/ask` blocks in the container config and both host files are replaced, not kept beside the new ones. Container nginx: `location = /api/chat` and prefix `/api/chat/` go to `http://chat:8000`, buffering off, 120 s read timeout, `client_max_body_size 4k`. Host nginx: `chat-limits.conf` (http context) holds `limit_req_zone $binary_remote_addr zone=chat:10m rate=6r/m;` and a `limit_conn_zone` named `chatconn`; both site files use `limit_req zone=chat burst=3 nodelay; limit_req_status 429; limit_conn chatconn 2;` on `/api/chat`, `/api/chat/challenge` and `/api/chat/conversation` only (not status or page). `check-chat-config.sh` fails on any of these missing. `smoke.sh` gains: `/api/chat/status` is 200 with `"state"`; `/api/chat/challenge` is 200 with `"nonce"`; `/api/chat/page/x` is 410; a POST to `/api/chat` returns JSON containing `"outcome"` (so nginx reached `chat`, not a 502 or the api's 404).

**Issue**
- Title: Add the chat service (own image), nginx routes, limits, dev compose and smoke checks
- Blocked by: Tasks 14, 17
- Owns: `deploy/site.compose.yml`, `compose.dev.yml`, `web/astro.config.ts`, `web/nginx/default.conf.template`, `deploy/nginx/bogdan.pozderca.com.conf`, `deploy/nginx/soap.pozderca.com.conf`, `deploy/nginx/chat-limits.conf`, `deploy/check-chat-config.sh`, `deploy/smoke.sh`
- Acceptance: `docker compose` brings `chat` up healthy from its own image with the example content and no key; the smoke script passes; the key is gone from `api`; `docker compose -f compose.dev.yml config -q` passes and lists an `chat` service.
- Falsify: `bash deploy/check-chat-config.sh` exits 0 (fails before); the CI `images` smoke step stays green.

- [ ] **Step 1: Write `check-chat-config.sh` first** (greps for the strings above, `docker compose -f deploy/site.compose.yml config -q` with dummy `IMAGE_TAG`, `WEB_PORT`, `SITE_ENV`, a check that `api`'s environment has no `ANTHROPIC_API_KEY` or `ASK_DAILY_SPEND_CAP` and `chat`'s has the key, that `chat` uses an image named `site-chat` with `mem_limit: 256m`, and that `compose.dev.yml` defines `chat`).
- [ ] **Step 2: Run it**; expect exit 1.
- [ ] **Step 3: Edit** compose and the four nginx files; add the smoke lines. SSE types stay out of `gzip_types`, which holds already. The smoke script asserts the chat stream reaches the browser unbuffered through every proxy hop (dev proxy included): `text/event-stream`, no `Content-Length`, no `Content-Encoding`, `X-Accel-Buffering: no`, and with a fake model that holds after its first delta, the first `text` event arrives while the stream is still open (owner: answers stream, never dumped at once).
- [ ] **Step 4: Run** the check script (expect 0), then build the three images locally (`docker build -f <dir>/Dockerfile -t ghcr.io/bogderp/site-<dir>:ci .` for `api`, `web` and `chat`), `IMAGE_TAG=ci WEB_PORT=8081 SITE_ENV=local docker compose -f deploy/site.compose.yml up -d --wait`, `deploy/smoke.sh http://127.0.0.1:8081`, then `docker compose ... down -v`. Expect every smoke line `ok`. Note the container's RSS from `docker stats --no-stream` in the commit paragraph.
- [ ] **Step 5: Commit** `deploy: add the chat service, routes and limits`.

---

### Task 19: Live verification script

**Files:**
- Create: `chat/scripts/verify_live.py`
- Test: `chat/tests/test_verify_live.py`

**Interfaces:**
- Consumes: Task 7 `AnthropicClient`, Task 6 `load_knowledge`, Task 17 CLI, Task 14 app.
- Produces: `python scripts/verify_live.py --check NAME` printing one JSON line per check; `--list` prints the names. Checks, each owning one "To verify during build" item: `forced-tool-choice` (does the configured model accept it; record 200 or 400), `export-tokens` (real `count_tokens` against `estimate_tokens`), `disconnect-usage` (close a stream after the first text and report what usage is available, ledger stays reserved), `ttft` (time to first token and total seconds, Haiku and Sonnet), `cache` (second call shows `cache_read_input_tokens > 0` with the effort setting applied), `rss` (VmRSS or `docker stats` of the server during one live stream), `eval-compare` (Haiku against Sonnet through Task 17). The run needs the owner's key and export; the script itself is tested with a fake client.

**Issue**
- Title: Add the live verification script for the spec's open checks
- Blocked by: Tasks 6, 7, 14, 17
- Owns: `chat/scripts/verify_live.py`, `chat/tests/test_verify_live.py`
- Acceptance: `--list` names the seven checks; each check runs against a fake client in tests and prints one JSON line; the issue comment records the live results after the owner's key and export exist.
- Falsify: `cd chat && uv run pytest tests/test_verify_live.py -q` and `uv run python scripts/verify_live.py --list` prints seven names (fails before).

- [ ] **Step 1: Write the failing tests**

```python
def test_list_names_the_seven_checks(capsys): ...
def test_forced_tool_choice_reports_400_as_unsupported_not_a_crash(): ...
def test_export_tokens_reports_estimate_and_real_count(): ...
def test_every_check_prints_exactly_one_json_line(): ...
def test_missing_key_exits_2_with_a_message(): ...
```

- [ ] **Step 2: Run** the file; expect FAIL.
- [ ] **Step 3: Implement** the script on the `ModelClient` seam; checks needing a server start `uvicorn` on a free port and stop it.
- [ ] **Step 4: Run** the file and ruff; expect PASS. The live run happens after Owner: create the `site-chat` workspace and Owner: decide the export's home; the lead pastes the seven lines into the issues they unblock (forced tool choice feeds stage B, RSS feeds the `mem_limit` in Task 18).
- [ ] **Step 5: Commit** `chat: add the live verification script`.

---

### Task 20: Thinking-state UI

**Files:**
- Create: `web/src/chat/thinking-state.ts`, `web/src/chat/thinking-particles.ts`; engine files the owner's reaction names (new formation files under `web/src/particles/formations/`, one registration line in `web/src/particles/registry.ts`)
- Test: `web/tests/unit/chat-thinking.test.ts`, `web/tests/e2e/chat-thinking.spec.ts`

**Interfaces:**
- Consumes: the `Thinking` seam (Task 13), `ChatEvent`, the spike's learnings (Task 0), Owner: react to the thinking spike.
- Produces: `thinkingState(events: ChatEvent[]): { phase: "waiting" | "dispatching" | "assembling" | "settled"; cited: string[] }` (pure; driven by real events, not a timer: request sent, first `text`, each `source`, `page`); `particleThinking: Thinking` selected by `mountChat` when WebGL is available and reduced motion is off, otherwise `textThinking` stays.

**Issue**
- Title: Build the dots thinking state from the chosen concept
- Blocked by: Task 13, Owner: react to the thinking spike
- Owns: `web/src/chat/thinking-state.ts`, `web/src/chat/thinking-particles.ts`, `web/src/particles/registry.ts`, `web/src/particles/formations/thinking*.ts`, `web/tests/unit/chat-thinking.test.ts`, `web/tests/e2e/chat-thinking.spec.ts`
- Acceptance: the concept the owner picked runs on the early `source` events and settles as text ends; reduced motion and no WebGL show the text line; the motion fits the six slots and the 192/320/512/1024 tiers. The chat ships without this task.
- Falsify: `cd web && npx vitest run tests/unit/chat-thinking.test.ts` and `npx playwright test tests/e2e/chat-thinking.spec.ts --project=w375` (fail before).

- [ ] **Step 1: Write the failing tests**

```ts
it("phase follows the event timeline: waiting -> dispatching on the first source -> assembling on the first text -> settled on done");
it("cited collects source doc ids in arrival order without duplicates");
it("a page event moves a settled state back to assembling until done");
it("no source event at all still reaches assembling on the first text");
// e2e: with reducedMotion 'reduce' and with WebGL off the plain thinking line shows; with the engine on, the formation id is bound and released on done
```

- [ ] **Step 2: Run** the unit file; expect FAIL.
- [ ] **Step 3: Implement** the reducer, then the particle version for the owner's chosen concept, on a replay of the spike's faked timeline first. Put it on 4400 as soon as it renders.
- [ ] **Step 4: Run** both files, `npm run check`, `npm test`; expect PASS. Record frame cost in the commit paragraph (perf gates are warnings until the perf pass).
- [ ] **Step 5: Commit** `agents: add the thinking state`.

---

### Task 21: Runbook additions

**Files:**
- Modify: `deploy/RUNBOOK.md`

**Interfaces:**
- Produces: a section `## Ask agent (owner steps)` covering: the Console workspace and key; the new `site-chat` image and its Watchtower label (the first deploy pulls `ghcr.io/bogderp/site-chat:staging`; `chat` deploys and restarts apart from `api`); the Portainer variable table (every `CHAT_*`, `ANTHROPIC_API_KEY`, `LANGFUSE_*` the compose file passes, with which are owner-only); installing `chat-limits.conf` before the site blocks and `nginx -t` then reload; checking the host nginx version and `limit_conn` behaviour with the curl commands from `check-chat-config.sh`; placing the export and running `python -m app.knowledge --check` in the `chat` container; the smoke run; the provider-limit drill; reading the first digest; rollback (stop `chat`; the home line reads unavailable and every other page is unaffected). The existing "Before you start" memory note is updated for the resized droplet (1,962 MB, no swap needed).

**Issue**
- Title: Add the ask agent owner steps to the runbook
- Blocked by: Tasks 15, 16, 17, 18, 19
- Owns: `deploy/RUNBOOK.md`
- Acceptance: every `CHAT_*` setting in `ChatSettings` appears in the section's table; each owner entry in this plan has a numbered step with a check command.
- Falsify: `cd chat && uv run python -c "import pathlib,sys; from app.config import ChatSettings; t=pathlib.Path('../deploy/RUNBOOK.md').read_text(); m=[n.upper() for n in ChatSettings.model_fields if n.startswith('ask_') and n.upper() not in t]; print(m); sys.exit(bool(m))"` exits 0 (fails before).

- [ ] **Step 1: Run the falsify command**; expect exit 1 listing every missing setting.
- [ ] **Step 2: Write the section** in the runbook's existing style (owner steps, a check line under each).
- [ ] **Step 3: Run the falsify command**; expect `[]` and exit 0.
- [ ] **Step 4: Commit** `runbook: add the ask agent owner steps`.

---

## Spec coverage

| Spec section | Task |
| --- | --- |
| Intent, Goals, Anti-goals (labels, no third-party script, site works without the agent) | 11, 13, 12, Global Constraints |
| Decision register 1-11 | 3, 12, 13 (2, 10); 0 and 20 (11) |
| Non-goals | not built; Global Constraints |
| Constraints (memory, CSP, client IP, budgets) | 18, 9 (own `client_ip` copy), 12, 13 |
| The knowledge export | 6 (export home: Owner entry) |
| Approaches considered: runtime, where it runs (own service and image), state, output shape | 2 (package, lockfile, Dockerfile), 7, 11, 17 (CI image), 18 (compose) |
| Approaches: page ambition | stage B; the `page` event reserved in 5, 13, 14 |
| Approaches: tracking | 1, 15, 16 |
| Approaches: bot defence | 9, 18 (nginx), 5 (client solver) |
| Shape of the system | 2, 14, 17, 18 |
| Request flow | 11, 14 |
| The model call | 7, 11 |
| Credential and provider caps | 7 (error mapping), 8 (provider block), Owner: Console, Task 21 drill |
| Output-only tools | 7 |
| Two calls | stage B; Task 19 checks forced `tool_choice` |
| Conduct rails | 6 (prompt), 7, 11 (structural), 17 (evals) |
| Eval bar | 6 (fixture), 17, Owner: CI eval key |
| Limits | 8, 9, 11, 18 |
| Limit-response contract | 3 (copy), 11, 13 |
| Stream and route contract | 5, 11, 14 |
| Home page status | 12, 14 (`compute_state`) |
| Contact modal | 4, 10, 13 |
| Generated pages | stage B |
| Thinking state | 0, 20 (default text line in 13) |
| Where it lives | 13 |
| Tracking | 1, 15, 16 |
| Droplet | done by the owner; Task 18 `mem_limit`, Task 19 `rss` |
| Contact endpoint `source` field (stays in `api`) | 4 |
| Delivery stages, Planning and delegation | this plan's Issue blocks |
| Owner-only steps | Owner entries |
| What is left to the builder | tasks 2 (schema), 6, 9 (PoW), 14, 16, 18 |
| To verify during build | forced tool choice, export tokens, disconnect usage, TTFT, Haiku vs Sonnet, `output_config`, RSS: 19 (and 7 for effort and `output_config`); Topics, trace deletion, Python 3.15: 1; `limit_conn` and nginx version: 21; shared-address traffic: Owner: read the first digest; provider limit behaviour: Owner: deploy; SVG twin and Turnstile or ALTCHA: stage B or not adopted |
