# Personal site rewrite: design

Date: 2026-12-09. Branch: `rewrite`.

The owner's brief (vision, scenes, tokens, copy) lives outside this public repo at
`.handoff/brief.md` on the owner's machine. It stays the source for scene detail and
copy. This document records what was verified, what was decided, where the brief is
overridden, and the order of delivery. Where the two disagree, this document wins.

## Intent

Replace the 2015 PHP portfolio with a site that positions the owner as a senior
engineer who builds production AI agents and the full-stack systems around them. One
bold idea, the signal line that resolves from noise into state into story, carried by
quiet type and space. Quality and performance come before feature count.

## Goals

- Every page is static HTML first. It is complete and readable with JS off.
- Lighthouse 95+ mobile, LCP under 1.5s, zero font layout shift, WCAG AA.
- One content source feeds the site, the resume PDF and the ask-agent.
- Deploys go through the existing Portainer; rollback is one stack variable.
- The site keeps working when the API is down. The andon light reports it.

## Non-goals

- No CMS, no database for content, no auth, no analytics in this pass.
- `/notes` is a later project.
- No changes to other services on the droplet.

## Anti-goals

- Decoration beyond the signal line: per-section fade-ups, hover effects on every card.
- Anything confidential from the owner's employer in a commit. The repo is public, so
  a pushed commit is a published one.
- A page that needs scroll tricks to be read.
- Secrets in the repo or in an image.

## Verified facts that change the brief

- The database is PostgreSQL, not MySQL. Production holds 11 real project rows; they
  are exported once into `content/archive.yaml` and the database is then unused.
- Default branch is `master` (not `main`); dev branch is `develop`.
- Production answers on five hostnames under one certificate: `bogdan.pozderca.com`,
  `pozderca.com`, `bogderp.io`, `bogdanpozderca.com`, `www.bogdanpozderca.com`.
  Dev answers on `soap.pozderca.com` and `soap.bogdanpozderca.com`.
- Two untracked paths are served from the production web root and must survive:
  `/keybase.txt` and `/lowly-worm/*`. The page also carries a
  `google-site-verification` meta tag that must carry over.
- Portainer is Business Edition and already runs on the droplet behind the host nginx.
  The droplet's Watchtower (label-enabled, weekdays 04:00 UTC) does the redeploys; there are no Portainer webhooks.
- The droplet has 1 vCPU, 1 GB RAM and no swap, with roughly 270 MB free. Images are
  never built on it, and every container gets a hard memory limit.
- PHP-FPM must keep running after cutover: another site on the box uses it.
- Host changes that need root (nginx, swap, stopping services) are done by the owner
  from files and commands this project prepares.
- Both old sites are plain git checkouts on the droplet, updated by hand. Nothing
  pulls automatically, so merging to `master` does not touch the running PHP site.

## Who does what

The lead agent has shell access to the droplet (Docker, read access to the nginx
blocks and the database) but no root and no Portainer login.

- Lead agent: exports the archive rows, writes the real nginx blocks from the live
  ones, smoke-tests the compose file with plain `docker compose` on the droplet.
- Owner: creates the two Portainer stacks and their variables, makes the two GHCR packages public after the
  first push, applies nginx and swap changes, sets up the
  uptime check.
- CI: pushes images with `GITHUB_TOKEN` (`packages: write`); Watchtower redeploys labelled containers.

## Decisions

Each is the designer's call unless marked (owner).

### Branches and environments

| Branch | Role | Hostname | Host port |
| --- | --- | --- | --- |
| `rewrite` | build branch; CI runs tests and builds, no deploy | none | none |
| `develop` | dev; CI pushes images only, nothing deploys it | none | none |
| `staging` | real content; CI pushes images, Watchtower redeploys | `soap.pozderca.com` | 8081 |
| `master` | prod; CI pushes images, Watchtower redeploys (cutover in phase 4) | `bogdan.pozderca.com` | 8080 |

The old PHP site stays untouched on `master` until cutover. First staging deploy merges
`rewrite` into `develop`, taking the rewrite tree wholesale.

### Repo layout

```
content/    example/ and real/ sets, YAML + Markdown, the only place copy lives
web/        Astro app, Dockerfile
api/        FastAPI app, Dockerfile
deploy/     site.compose.yml, host nginx blocks, cutover runbook
.github/    workflows
compose.dev.yml
```

PHP, Composer, Ruby, Compass and the Ubuntu webfonts are deleted on `rewrite`.
`assets/images/bogdan.png` moves into `web/`.

### Frontend

Astro with TypeScript, static output (owner approved, replacing the brief's React
Router). Pages ship no JS by default. React is used only for the two stateful
widgets, the ask box and the terminal, as lazily hydrated islands. Scroll scenes are
plain TypeScript modules with GSAP and canvas. Tailwind v4 with the brief's tokens
as CSS variables. Package manager: npm.

Overrides to the brief's library list. Owner direction (2026-12-09): go all out on
motion in phase 2 and optimize in a dedicated motion performance pass (phase 2b).

- **Motion tools are open.** GSAP and all its plugins (ScrollTrigger, SplitText, Flip,
  DrawSVG, MorphSVG, MotionPath and others; free on npm since 3.13), plus other tools
  where they add something: Lenis smooth scroll, WebGL, Three.js, canvas or shaders for
  the hero signal. All of it loads lazily after first paint.
- **Scenes load after first paint.** The prerendered still frame is the LCP element.
  GSAP, the canvas signal and each scene are dynamic imports started on idle. Easter
  eggs are separate lazy chunks behind one small key listener.
- **Fonts are self-hosted.** Archivo variable (`wght` + `wdth`), subset to Latin and
  Latin Extended, preloaded, with a size-adjusted fallback. No third-party requests.
- **Budgets.** No render-blocking JS. Home route total JS target 90 KB gzip before any
  egg or the ask box loads, initial JS target 5 KB; Lighthouse mobile performance 95+,
  CLS at most 0.02, LCP at most 1500 ms. During phase 2 these performance gates warn
  and report numbers without failing CI; the phase 2b motion performance pass makes
  them blocking again. Accessibility and best-practices at 95+ and axe stay blocking.

Scene rules, relaxed by the owner (2026-12-09): any property, SVG attribute, canvas,
WebGL or shader effect may animate where it makes the motion better; phase 2b tunes
cost. Kept: every scene has a still final frame; `prefers-reduced-motion` gets the
final frames with the signal stopped; with JavaScript off or failed, every page works
and shows its still frames; no pinning under 768px unless a richer phone design
clearly needs it (ledgered).

`wdth` is the one animated property that relayouts. It is allowed on the hero name
only, inside a box sized for the widest setting with `contain: layout paint`, so
nothing else on the page moves. If it drops frames on a mid-range phone, the phone
gets the final width without the animation.

**Routes.** Every route builds to static HTML. `/work/<slug>` pages come from the
work collection. The 404 page builds to `404.html` and is wired with `error_page`
in the container nginx. An empty collection hides its section instead of failing.

**View transitions** use the browser's cross-document view transitions in CSS, with
no client-side router. Browsers without support get a normal page load.

**Dark mode** is in scope. It follows the system setting, with no toggle. Tests add
one dark pass at 1440 and a contrast check of both themes.

### Content

Content is files, not a database (owner approved). An edit is a commit; CI has it
live in minutes.

There are two sets with one schema: `content/example/` and `content/real/` (owner:
dev shows example data). The `CONTENT_SET` build argument picks one; `develop`
defaults to `example` and `master` to `real`. Employer case studies are deferred
(owner), so `real` starts with public material only: bio, experience at resume
level, archive, personal projects. `example` carries placeholder case studies so
every page and scene can be built now.

Each set holds `site.yaml` (identity, contact, pillars, skills), `experience.yaml`,
`archive.yaml`, `projects.yaml`, `ask.yaml`, and `work/<slug>.md` with front matter.
`content/eggs.yaml` is shared. Astro content collections load the chosen set and
validate it with Zod schemas; a schema error fails the build. The API image copies
the same set and reads the files directly, so the two images share a source but
not a build step.

`archive.yaml` takes titles, descriptions and links from the production database
rows and awards from the brief; where they differ on wording, the database wins.
Dead `github.com/bogdanpozderca/...` links are re-pointed to `bogderp` or dropped.

`ask.yaml` holds the suggested questions and their answers as reviewed copy. The
answers are drafted once, read by the owner, and committed, so they work with no
API key and say nothing the owner has not approved.

Copy rules: sentence case, no internal codes, customer names, ticket or PR numbers.
A result line without a confirmed number is omitted, not stubbed. Unconfirmed
employer detail is never committed, not even as a placeholder; open items are tracked
in the untracked `.handoff/open-items.md`.

### Resume PDF

A print-only route renders the resume from the content collections. The web image build runs
headless Chromium (Playwright) against the built site and writes `resume.pdf` into
the static output. The public PDF carries no phone number and no street or ZIP.
GitHub links use `bogderp`.

It is one US Letter page in the site's tokens, keeping the 2024 resume's order:
education, experience, projects, skills, activities. If the owner supplies the newer
draft template, its layout replaces this one.

Old URLs `/resume`, `/resume.html`, `/Bogdan-Pozderca-Resume.pdf` and `/index.php`
redirect (301) to their new homes in the container nginx.

### API

FastAPI on Python 3.15, uv, one uvicorn worker, non-root. SQLite in WAL mode on a
named volume.

- `GET /api/status`: version, deploy time, uptime.
- `GET /api/eggs`, `POST /api/eggs/{id}`: anonymous counts; ids validated against
  `eggs.yaml`; per-IP rate limit.
- `POST /api/ask`: SSE stream from the Anthropic API. System prompt is built from
  the content files and nothing else; no tools. Question length capped, response capped
  near 400 tokens, per-IP rate limit, daily spend cap computed from reported token
  usage and stored in SQLite, answers to the suggested questions cached. Model is
  set by `ASK_MODEL`, default a Haiku-class model. With no key or with the cap hit,
  the endpoint returns a typed refusal and the UI shows the cached suggested answers.
- OpenAPI at `/api/docs`. The web side uses one small hand-typed client; four
  endpoints do not justify a generator (owner approved).

The client IP comes from `X-Forwarded-For` as set by the host nginx; the API trusts
that header only from the stack's internal network.

### Containers and deploy

Images are built in GitHub Actions and pushed to GHCR, tagged with the commit SHA
and with the branch name.

| Image | Runtime | Memory limit |
| --- | --- | --- |
| `site-web` | `nginx:alpine`, static files, proxies `/api/` to `api` | 32 MB |
| `site-api` | `python:3.15-slim`, uvicorn | 128 MB |

Only `web` publishes a port, bound to `127.0.0.1`. Every service has a healthcheck,
`restart: unless-stopped` and rotated `json-file` logs. Stack variables in Portainer:
`SITE_ENV`, `PUBLIC_HOST`, `WEB_PORT`, `IMAGE_TAG`, `ANTHROPIC_API_KEY`,
`ASK_DAILY_SPEND_CAP`.

**Deploy trigger** (owner approved, replacing the brief's tag commits). The compose
file reads `image: ...:${IMAGE_TAG}`. Each stack sets `IMAGE_TAG` to its branch
name. After pushing images, Watchtower on the droplet (label-enabled, weekdays 04:00 UTC)
redeploys labelled containers. CI never commits to the repo. Rollback is setting
`IMAGE_TAG` to an earlier commit SHA in the stack and redeploying.

**Host nginx.** Prepared files in `deploy/nginx/`. Each block keeps its existing
certificate lines and proxies to the web container. `/api/ask` gets
`proxy_buffering off` in both the host nginx and the container nginx, or the stream
stalls. Production serves `bogdan.pozderca.com` as canonical and 301s the other four
hostnames to it; `soap.bogdanpozderca.com` 301s to `soap.pozderca.com`.
`/keybase.txt` and `/lowly-worm/` stay served from disk by the host nginx. The dev
block adds `X-Robots-Tag: noindex`.

**Rollback.** Before cutover the runbook copies the PHP tree aside and saves the
current nginx block. Rolling back is restoring that block and reloading nginx.

**Memory.** Both stacks together are limited to 320 MB and should idle near 150 MB.
The runbook asks the owner to add a swap file before the first deploy. At cutover,
once a final dump is taken, PostgreSQL is stopped and uninstalled; nothing else on
the droplet uses it.

### Tests

Vitest for the React islands and scene logic; the build itself validates content. Playwright at 375, 768 and 1440 widths,
plus a reduced-motion pass and a JS-disabled pass that asserts every scene's still
frame and all copy are present. axe checks in Playwright. pytest for the API with
the Anthropic client faked. Lighthouse CI as above.

## Delivery order

Each phase ends in something that runs. Nothing in a later phase blocks an earlier
phase's deploy.

0. **Foundation.** Scaffold `web/`, `api/`, `content/` with schema and real copy,
   tokens and fonts, `/api/status`, both Dockerfiles, compose files, CI through to
   GHCR, the Watchtower label check. Exit: `docker compose -f compose.dev.yml up`
   serves a prerendered home page with a live andon light, CI is green.
1. **Static site.** Every page and every scene as its still final frame. Work pages,
   `/agents`, `/about`, 404, footer nameplate, resume PDF pipeline, built against
   the example set. No scroll JS.
   Exit: budgets pass, JS-disabled pass is green. **This is the first version that
   goes to `soap.pozderca.com`.**
2. **Motion.** A shared scene harness first (lazy loader, ScrollTrigger setup,
   reduced-motion and mobile switches), then the hero signal canvas, scenes 2 to 4,
   the pinned case-study visuals and view transitions.
3. **Agent and eggs.** `/api/ask` with its UI, the eggs API, then the ten easter
   eggs as isolated lazy modules behind one registry.
4. **Hardening and cutover.** Real-device performance, accessibility sweep, cross-
   browser pass, content confirmations, then the production runbook.

## Left to the builder

- Component breakdown, file names inside `web/` and `api/`, and test structure.
- The synthetic signal generator and how its bands map to the experience data.
- Vector reconstructions for case-study visuals, within the tokens.
- Sound for eggs is synthesized with WebAudio; no audio files.
- Rate-limit numbers and the default spend cap, chosen conservatively and exposed
  as environment variables.
