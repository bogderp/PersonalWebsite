# Phase 0: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A prerendered home page with a live status light, served from two containers, built and pushed by CI, ready for the owner to deploy to the dev hostname.

**Architecture:** Astro builds static HTML from one of two content sets in `content/`. An unprivileged nginx container serves it and proxies `/api/` to a small FastAPI container. GitHub Actions tests, builds and pushes both images, then calls a Portainer stack webhook.

**Tech Stack:** Astro (current major) + TypeScript, Tailwind v4, Vitest, Playwright, Lighthouse CI; Python 3.12, FastAPI, uv, pytest, ruff; Docker, nginx, GitHub Actions, GHCR.

**Spec:** `docs/superpowers/specs/2026-12-09-site-rewrite-design.md`. Scene and copy detail: `.handoff/brief.md` (untracked, absolute path given in each task brief).

## Global Constraints

- Node 24, npm. Python 3.12, uv. No other package managers.
- Before writing config for Astro, Tailwind, FastAPI or Playwright, check current docs through Context7. Do not write these from memory.
- The repo is public. No secrets, no `.env`, and no employer, customer or internal product names anywhere, including example content, tests and comments. Example content is invented and generic.
- No third-party network requests from the built site. Fonts are self-hosted.
- Copy is sentence case. No all-caps labels, no arrows on links.
- Animate only `transform`, `opacity` and (hero name only) `wdth`. Phase 0 adds no scroll JS.
- Home route total JS at most 90 KB gzip. No render-blocking JS.
- Memory limits: `web` 32 MB, `api` 128 MB. Only `web` publishes a port, on `127.0.0.1`.
- Comments explain why, never what. Default to none. Doc comment at most 4 lines, inline at most 2.
- Commit messages: subject plus one tight paragraph. Commit locally after each task. Never push; the lead pushes.
- Colors: aluminum `#ECEEEC`, gun-metal `#1F2833`, spindle `#8A9299`, signal blue `#4A90E2`, andon green `#2E9E5B`, amber `#E0A21B`, red `#D64541`. Dark mode swaps aluminum and gun-metal by `prefers-color-scheme`; andon colors do not change.
- Type scale in px: 14 / 17 / 21 / 27 / 33 / 52 / 84 / 132. Body 17px, line-height 1.5, measure under 75 characters.

## Review Focus

1. API container stopped or never started: the web container still starts and serves every page; `/api/status` returns 502; the light shows red. (Task 5)
2. JavaScript disabled: all copy is present and the light shows its neutral state with readable text. (Task 4)
3. Empty `work` collection, as in the real set today: the build succeeds and the home page omits the case-study section. (Task 2)
4. Content file missing a required field, or `CONTENT_SET` set to an unknown name: the build fails and names the file and field. (Task 2)
5. API slower than 4 seconds: the status poll gives up and shows red; it never hangs or stacks requests. (Task 4)

---

## File Structure

```
content/
  eggs.yaml                      shared egg registry (ids only in phase 0)
  example/                       invented placeholder set, structurally complete
  real/                          public material only; work/ is empty for now
    site.yaml experience.yaml archive.yaml projects.yaml ask.yaml work/*.md
web/
  package.json astro.config.ts tsconfig.json lighthouserc.json playwright.config.ts
  src/content.config.ts          collections, reads CONTENT_SET
  src/content/schemas.ts         Zod schemas, importable without Astro
  src/styles/global.css          Tailwind import + tokens
  src/assets/fonts/              Archivo variable woff2 + OFL.txt
  src/assets/bogdan.png          moved from assets/images/
  src/layouts/Base.astro
  src/components/AndonLight.astro
  src/lib/api.ts                 hand-typed API client
  src/lib/andon.ts               latency classification and poll loop
  src/pages/index.astro 404.astro
  scripts/check-budget.mjs       gzip JS budget for dist/index.html
  nginx/default.conf.template
  tests/unit/*.test.ts  tests/e2e/*.spec.ts
  Dockerfile
api/
  pyproject.toml uv.lock
  app/main.py app/config.py app/status.py
  tests/test_status.py
  Dockerfile
deploy/
  site.compose.yml
  nginx/soap.pozderca.com.conf  nginx/bogdan.pozderca.com.conf
  RUNBOOK.md
compose.dev.yml
.github/workflows/ci.yml
```

## Order

Wave 1 in parallel: Tasks 1, 2, 3 (disjoint directories; Task 2 codes against the shapes below, not against Task 1's files). Wave 2 in parallel: Tasks 4 and 5. Wave 3: Task 6, then Task 7.

## Shared Interfaces

Content shapes. Every list item has a unique kebab-case `id`.

```yaml
# site.yaml
name: string
role: string
location: string
tagline: string            # hero paragraph
about_short: string
about_long: string         # markdown
contact: { email: string, linkedin: url, github: url }
pillars: [{ id, title, body }]
skills: [{ id, group, items: [string] }]
education: [{ id, school, degrees: [string], graduated: "YYYY-MM" }]
interests: [string]
languages: [string]

# experience.yaml: one row per title held
- { id, company, title, start: "YYYY-MM", end: "YYYY-MM" | null, location, summary?: string }

# archive.yaml
- { id, title, description, github?: url, demo?: url, award?: string }

# projects.yaml
- { id, title, description, stack: [string], url?: url }

# ask.yaml
- { id, question, answer }

# work/<slug>.md front matter; body is markdown
title: string
summary: string
order: number
featured: boolean
stack: [string]

# content/eggs.yaml
- { id, name }
```

API status, served at `GET /api/status`:

```json
{ "status": "ok", "version": "<git sha or 'dev'>", "env": "local|dev|prod",
  "started_at": "<ISO 8601 UTC>", "uptime_seconds": 0 }
```

Ports inside the stack: `web` listens on 8080, `api` on 8000.

---

### Task 1: Content sets (lead does `real`, a worker does `example`)

**Files:**
- Create: `content/eggs.yaml`, `content/example/**`, `content/real/**`
- Delete: `index.php`, `resume.html`, `lib/`, `composer.*`, `Gemfile*`, `config.rb`, `.ruby-*`, `.scss-lint.yml`, `.env-template`, `assets/stylesheets/`, `assets/javascripts/`, `assets/fonts/`
- Keep until Task 2 moves it: `assets/images/bogdan.png`. Keep `Bogdan-Pozderca-Resume.pdf` until phase 1 replaces it.

**Interfaces:**
- Produces: files matching Shared Interfaces exactly. `example/work/` holds three files, two with `featured: true`. `real/work/` holds only `.gitkeep`.

- [ ] **Step 1 (lead):** Export the 11 production project rows to `content/real/archive.yaml`. Ids are kebab-case titles. Add the four hackathon awards from the 2024 resume. Check each GitHub link; re-point to `bogderp` where the repo exists there, drop the link where it 404s.
- [ ] **Step 2 (lead):** Write the rest of `content/real/` from the public 2024 resume only: roles through Popular Pays, education, skills, interests, languages, the two home-automation projects. `ask.yaml` is an empty list. No current-employer detail.
- [ ] **Step 3 (worker):** Write `content/example/` as an invented engineer's site with the same structure and realistic lengths: tagline 30 to 45 words, `about_long` three paragraphs, three pillars, four roles across two companies, five archive rows, two projects, three `ask` rows, three case studies of 250 to 400 words with Problem / What I built / How / Stack headings. Company and product names are obviously fictional.
- [ ] **Step 4:** Write `content/eggs.yaml` with the ten ids: `konami`, `gamepad`, `terminal`, `goal`, `piano`, `off-piste`, `genome`, `salut`, `console`, `soapbox`.
- [ ] **Step 5:** Verify. Run: `uv run --with pyyaml python -c "import yaml,glob;[yaml.safe_load(open(f)) for f in glob.glob('content/**/*.yaml',recursive=True)]"`. Expected: no output. Lead runs the banned-terms check against `.handoff/banned-terms.txt`; expected: no matches.
- [ ] **Step 6:** Commit.

### Task 2: Web scaffold, tokens, content collections, home page

**Files:**
- Create: everything under `web/` in File Structure except `src/components/AndonLight.astro`, `src/lib/api.ts`, `src/lib/andon.ts`, `nginx/`, `Dockerfile`
- Move: `assets/images/bogdan.png` to `web/src/assets/bogdan.png`
- Test: `web/tests/unit/schemas.test.ts`, `web/tests/e2e/home.spec.ts`

**Interfaces:**
- Consumes: Shared Interfaces content shapes. While Task 1 is in flight, build against a minimal fixture set at `web/tests/fixtures/content/`.
- Produces:
  - `web/src/content/schemas.ts` exports `siteSchema`, `experienceSchema`, `archiveSchema`, `projectSchema`, `askSchema`, `workSchema`, `eggSchema` (Zod objects for one entry each).
  - Collections named `site`, `experience`, `archive`, `projects`, `ask`, `work`, `eggs`.
  - `Base.astro` props: `{ title: string; description: string }`, with a named slot `status` in the header's top-right corner.
  - npm scripts: `dev`, `build`, `check` (astro check), `test` (vitest run), `e2e` (playwright), `budget` (check-budget), `lhci`.
  - `CONTENT_SET` env var, default `example`; `PUBLIC_SITE_URL` env var for the canonical URL.

- [ ] **Step 1: Write failing schema tests** in `schemas.test.ts`:

```ts
it("accepts a complete site entry", () => expect(siteSchema.safeParse(validSite).success).toBe(true));
it("rejects a site entry without a tagline", () => {
  const { tagline, ...rest } = validSite;
  const r = siteSchema.safeParse(rest);
  expect(r.success).toBe(false);
  expect(r.error!.issues[0].path).toEqual(["tagline"]);
});
it("rejects an experience row whose end precedes its start", () =>
  expect(experienceSchema.safeParse({ ...validRole, start: "2020-06", end: "2019-05" }).success).toBe(false));
it("accepts an experience row with a null end", () =>
  expect(experienceSchema.safeParse({ ...validRole, end: null }).success).toBe(true));
it("rejects an id that is not kebab-case", () =>
  expect(archiveSchema.safeParse({ ...validArchive, id: "Not Kebab" }).success).toBe(false));
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3:** Scaffold Astro (static output, TypeScript strict) and write `schemas.ts`. Run `npm test`. Expected: PASS.
- [ ] **Step 4:** Write `src/content.config.ts`. Read `process.env.CONTENT_SET ?? "example"`; throw `Unknown CONTENT_SET "<value>". Expected "example" or "real".` for anything else. Loaders point at `../content/<set>/` and `../content/eggs.yaml`.
- [ ] **Step 5:** Tokens in `global.css` as CSS variables registered with Tailwind's `@theme`, using the exact colors and type scale from Global Constraints, light and dark.
- [ ] **Step 6:** Font. Fetch Archivo variable (`wdth` 62 to 125, `wght` 100 to 900) from the Google Fonts repository, subset to Basic Latin, Latin-1 and Latin Extended-A, write `Archivo-Variable.woff2` and `OFL.txt`. Register it through Astro's fonts API with the local provider if it can declare the width range; otherwise a hand-written `@font-face` with `font-stretch: 62% 125%`, `font-display: swap` and a size-adjusted fallback face. Preload it. Report the file size; over 90 KB, subset harder.
- [ ] **Step 7:** `Base.astro`: lang, viewport, title, description, canonical, the existing `google-site-verification` value `8lNmbwBR5WhCLJGRySZCtgnBcIaaVztC5vJu12KEXt4`, color-scheme meta, skip link, header with `status` slot, `main`, footer with contact links from `site`.
- [ ] **Step 8:** `index.astro`: name as `h1`, role and location, tagline, the three pillars, a featured case-study list that renders nothing when no entry has `featured: true`, an experience list. Text in columns 2 to 8 of a 12-column grid at 1024px and up. `404.astro`: heading "This page went off-piste." and a link home.
- [ ] **Step 9: Write e2e tests** in `home.spec.ts`, run against `astro preview` at 375, 768 and 1440 wide:

```ts
test("home shows the name and tagline", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(site.name);
  await expect(page.getByText(site.tagline)).toBeVisible();
});
test("no request leaves the origin", async ({ page }) => {
  const foreign: string[] = [];
  page.on("request", r => { if (new URL(r.url()).origin !== baseOrigin) foreign.push(r.url()); });
  await page.goto("/");
  expect(foreign).toEqual([]);
});
test("no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("axe finds no violations", ...);   // light and dark color schemes
test("unknown path serves the 404 page", ...);
```

- [ ] **Step 10:** `scripts/check-budget.mjs`: parse `dist/index.html`, gzip every referenced script, exit 1 with the total when over 90 KB. `lighthouserc.json`: `staticDistDir: ./dist`, mobile emulation, assert performance, accessibility and best-practices at 0.95 or higher.
- [ ] **Step 11:** Verify all of: `npm run check`, `npm test`, `CONTENT_SET=example npm run build`, `CONTENT_SET=real npm run build`, `npm run e2e`, `npm run budget`, `npm run lhci`. Expected: all pass. Then `CONTENT_SET=nope npm run build`; expected: fails with the message from Step 4. Then delete `tagline` from a copy of the fixture set and build against it; expected: fails naming `site` and `tagline`.
- [ ] **Step 12:** Commit.

### Task 3: API skeleton with `/api/status`

**Files:**
- Create: `api/pyproject.toml`, `api/uv.lock`, `api/app/__init__.py`, `api/app/main.py`, `api/app/config.py`, `api/app/status.py`
- Test: `api/tests/test_status.py`

**Interfaces:**
- Produces:
  - `app.main:app`, a FastAPI instance with `docs_url="/api/docs"`, `openapi_url="/api/openapi.json"`.
  - `app.config.Settings` (pydantic-settings): `site_env: Literal["local","dev","prod"] = "local"`, `git_sha: str = "dev"`, `data_dir: Path = Path("/data")`. Env names: `SITE_ENV`, `GIT_SHA`, `DATA_DIR`.
  - `GET /api/status` returning `StatusResponse` exactly as in Shared Interfaces, with `Cache-Control: no-store`.

- [ ] **Step 1: Write failing tests:**

```python
def test_status_shape(client):
    r = client.get("/api/status")
    assert r.status_code == 200
    assert set(r.json()) == {"status", "version", "env", "started_at", "uptime_seconds"}
    assert r.json()["status"] == "ok"
    assert r.headers["cache-control"] == "no-store"

def test_status_reports_env_and_sha(monkeypatch, make_client):
    monkeypatch.setenv("SITE_ENV", "dev"); monkeypatch.setenv("GIT_SHA", "abc1234")
    body = make_client().get("/api/status").json()
    assert (body["env"], body["version"]) == ("dev", "abc1234")

def test_uptime_advances(client, freezer):
    first = client.get("/api/status").json()["uptime_seconds"]
    freezer.tick(5)
    assert client.get("/api/status").json()["uptime_seconds"] == first + 5

def test_started_at_is_utc_iso(client):
    assert datetime.fromisoformat(client.get("/api/status").json()["started_at"]).utcoffset() == timedelta(0)

def test_unknown_site_env_fails_startup(monkeypatch, make_client):
    monkeypatch.setenv("SITE_ENV", "staging")
    with pytest.raises(ValidationError): make_client()

def test_docs_served_under_api_prefix(client):
    assert client.get("/api/docs").status_code == 200
    assert client.get("/docs").status_code == 404
```

- [ ] **Step 2:** Run `uv run pytest`. Expected: FAIL, import error.
- [ ] **Step 3:** Implement. `started_at` is captured once in the app lifespan. Dev dependencies: pytest, httpx, pytest-freezer, ruff.
- [ ] **Step 4:** Run `uv run pytest && uv run ruff check . && uv run ruff format --check .`. Expected: 6 passed, no lint findings.
- [ ] **Step 5:** Commit.

### Task 4: Status light and API client

**Files:**
- Create: `web/src/lib/api.ts`, `web/src/lib/andon.ts`, `web/src/components/AndonLight.astro`
- Modify: `web/src/pages/index.astro` and `404.astro` (fill the `status` slot)
- Test: `web/tests/unit/andon.test.ts`, `web/tests/unit/api.test.ts`, `web/tests/e2e/andon.spec.ts`

**Interfaces:**
- Consumes: `Base.astro` `status` slot (Task 2); `/api/status` shape (Task 3).
- Produces:
  - `api.ts`: `type ApiStatus`, `getStatus(signal?: AbortSignal): Promise<ApiStatus>`, `class ApiError extends Error { status: number }`. All paths are relative (`/api/...`).
  - `andon.ts`: `type AndonState = "unknown" | "green" | "amber" | "red"`; `classify(latencyMs: number | null): AndonState` with green under 800, amber from 800, red for `null`; `startPolling(onState: (s: AndonState) => void, opts?: { intervalMs?: number; timeoutMs?: number }): () => void`, defaults 30000 and 4000, returning a stop function.
  - `AndonLight.astro` renders `<span data-andon="unknown">` with visible-to-screen-readers text; the script sets `data-andon` and the text ("API status: ok", "slow", "down", "checking").

- [ ] **Step 1: Write failing unit tests:**

```ts
it.each([[0,"green"],[799,"green"],[800,"amber"],[3999,"amber"],[null,"red"]])("classify(%s) is %s", ...);
it("reports red when the request exceeds the timeout", async () => { /* fake timers, fetch never resolves, advance 4000 */ });
it("reports red on a 502", ...);
it("reports red when the body is not JSON", ...);
it("does not start a second request while one is in flight", async () => { /* interval 1000, fetch pending, advance 3000, expect 1 call */ });
it("stops polling after stop() is called", ...);
it("pauses while the document is hidden and polls once on return", ...);
it("getStatus throws ApiError with the status code on a non-2xx", ...);
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. The light's script is loaded with a dynamic import on idle so it is never render-blocking. State is shown by color and by text, never color alone. The dot does not animate.
- [ ] **Step 4: Write e2e tests** in `andon.spec.ts`:

```ts
test("light turns green when the API answers", ...);      // route /api/status to a 200 fixture
test("light turns red when the API is down", ...);        // route /api/status to abort
test("without JS the light reads 'API status: checking'", ...);  // javaScriptEnabled: false; all home copy still present
```

- [ ] **Step 5:** Run `npm test && npm run e2e && npm run budget`. Expected: all pass.
- [ ] **Step 6:** Commit.

### Task 5: Images, container nginx, compose files

**Files:**
- Create: `web/Dockerfile`, `web/nginx/default.conf.template`, `api/Dockerfile`, `deploy/site.compose.yml`, `compose.dev.yml`, `.dockerignore`
- Test: `deploy/smoke.sh`

**Interfaces:**
- Consumes: `npm run build` and `CONTENT_SET` (Task 2); `app.main:app` and env names (Task 3).
- Produces:
  - Images `ghcr.io/bogderp/site-web` and `ghcr.io/bogderp/site-api`. Build context for both is the repo root. Build args: `CONTENT_SET` (web, api), `GIT_SHA` (api).
  - `web` serves on 8080 as a non-root user, with `GET /healthz` answered by nginx itself.
  - `deploy/site.compose.yml` reads `IMAGE_TAG`, `WEB_PORT`, `SITE_ENV`, `PUBLIC_HOST`, `ANTHROPIC_API_KEY` (optional), `ASK_DAILY_SPEND_CAP` (optional).
  - `deploy/smoke.sh <base-url>` exits non-zero on the first failed check.

- [ ] **Step 1: Write `deploy/smoke.sh` first.** Checks, each printing one line:
  - `/` is 200 and contains `<h1`
  - `/healthz` is 200
  - `/api/status` is 200 with `"status":"ok"`
  - `/no-such-page` is 404 and its body contains "off-piste"
  - `/resume.html`, `/index.php` answer 301
  - a `/_astro/*` asset from the home page has `Cache-Control` containing `immutable`; `/` has `no-cache`
  - response to `Accept-Encoding: gzip` on `/` is gzip-encoded
- [ ] **Step 2:** `web/Dockerfile`: Node 24 build stage running `npm ci` and `npm run build`; final stage `nginxinc/nginx-unprivileged:alpine` with only `dist/` and the config. `api/Dockerfile`: `python:3.12-slim`, dependencies from `uv.lock` with `uv sync --frozen --no-dev`, non-root user, one uvicorn worker on 8000, the chosen content set copied to `/app/content`, `HEALTHCHECK` on `/api/status`.
- [ ] **Step 3:** `default.conf.template`. Requirements the test pins: listen 8080; `error_page 404 /404.html`; `/_astro/` cached one year immutable, HTML `no-cache`; gzip for text types; `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`; 301s `/resume.html` and `/Bogdan-Pozderca-Resume.pdf` to `/resume.pdf`, `/index.php` to `/`. Proxy `/api/` to the `api` service **with a `resolver 127.0.0.11` and the upstream in a variable**, so nginx starts and serves pages when `api` does not resolve. `location = /api/ask` sets `proxy_buffering off`, `proxy_http_version 1.1` and a 120s read timeout. Pass `X-Forwarded-For` through unchanged.
- [ ] **Step 4:** `deploy/site.compose.yml`: both services with `restart: unless-stopped`, `mem_limit` 32m and 128m, healthchecks, `json-file` logging at `max-size: 10m`, `max-file: "3"`; `web` publishes `127.0.0.1:${WEB_PORT}:8080`; `api` mounts the named volume `api-data` at `/data` and publishes nothing; `web` has no `depends_on`. `compose.dev.yml`: Astro dev server and uvicorn `--reload` with the source mounted, Astro's dev proxy sending `/api` to the API.
- [ ] **Step 5:** Verify. Build both images with `CONTENT_SET=example`. Run: `IMAGE_TAG=local WEB_PORT=8081 SITE_ENV=local docker compose -f deploy/site.compose.yml up -d --wait && deploy/smoke.sh http://127.0.0.1:8081`. Expected: every check passes.
- [ ] **Step 6: API-down check.** Run: `docker compose -f deploy/site.compose.yml stop api`, then `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8081/` and `.../api/status`. Expected: `200` and `502`. Then `docker compose ... down && docker compose ... up -d web`. Expected: `web` reaches healthy with `api` never started.
- [ ] **Step 7:** Report `docker stats --no-stream` memory for both containers and both image sizes. Expected: web under 20 MB, api under 100 MB resident.
- [ ] **Step 8:** Commit.

### Task 6: CI

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: npm scripts (Task 2), `uv run pytest` and ruff (Task 3), Dockerfiles and `smoke.sh` (Task 5).
- Produces: repository secrets expected, both optional: `PORTAINER_WEBHOOK_DEVELOP`, `PORTAINER_WEBHOOK_MASTER`.

- [ ] **Step 1:** Workflow on push to `rewrite`, `develop`, `master` and on pull requests. Default `permissions: contents: read`. Concurrency group per ref, cancelling superseded runs.
  - Job `web`: `npm ci`, `check`, `test`, build with both content sets, `e2e`, `budget`, `lhci`.
  - Job `api`: `uv sync --frozen`, ruff check and format check, pytest.
  - Job `images` (needs both): build both images with Buildx and the GitHub Actions cache; run the stack and `smoke.sh` against it. On `develop` and `master` only: `permissions: packages: write`, push tags `<sha>` and `<branch>`, then POST to that branch's webhook secret if it is set. `CONTENT_SET` is `real` on `master`, `example` otherwise. `GIT_SHA` is the commit SHA.
- [ ] **Step 2:** Pin every third-party action to a full commit SHA with the version in a trailing comment.
- [ ] **Step 3:** Verify locally with `actionlint`. Expected: no findings. The lead pushes `rewrite` and confirms the run is green.
- [ ] **Step 4:** Commit.

### Task 7: Host nginx blocks and runbook (lead)

**Files:**
- Create: `deploy/nginx/soap.pozderca.com.conf`, `deploy/nginx/bogdan.pozderca.com.conf`, `deploy/RUNBOOK.md`

- [ ] **Step 1:** Write both blocks from the live ones, keeping their certificate lines. Dev proxies to `127.0.0.1:8081`, adds `X-Robots-Tag: noindex`, and 301s `soap.bogdanpozderca.com` to `soap.pozderca.com`. Prod proxies to `127.0.0.1:8080`, 301s the four other hostnames to `bogdan.pozderca.com`, and keeps `/keybase.txt` and `/lowly-worm/` served from disk. Both set `X-Forwarded-For` to `$remote_addr` (overwriting, not appending) and turn `proxy_buffering off` for `/api/ask`.
- [ ] **Step 2:** `RUNBOOK.md`, owner steps in order: add a swap file; make both GHCR packages public; create the `site-dev` stack from the repo with its variables; add the stack webhook URL as `PORTAINER_WEBHOOK_DEVELOP`; back up and replace the soap nginx block, `nginx -t`, reload; run `deploy/smoke.sh https://soap.pozderca.com`. Then the rollback steps. Production cutover is a stub that phase 4 fills in.
- [ ] **Step 3:** On the droplet, without root: pull the pushed images and run `site.compose.yml` on port 8081 with plain `docker compose`, run `smoke.sh` against `127.0.0.1:8081`, record memory, then bring it down. Expected: all checks pass and the box keeps at least 100 MB available.
- [ ] **Step 4:** Commit.

## Exit

`docker compose -f compose.dev.yml up` serves the home page with a green light. CI is green on `rewrite`. The owner has a runbook for the first dev deploy. Phase 1 gets its own plan.
