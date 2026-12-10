# Phase 2: Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the toolchain first (Node 26, Python 3.15 or 3.14, current lhci and lockfiles), then put the signal line in motion on top of the phase 1 still frames: a shared scene harness, the live hero signal canvas with the widening name, scenes 2 to 4 scrubbed by scroll (pinned from 768px), pinned case-study visuals, and cross-document view transitions. Every still frame stays exactly what phase 1 ships, for JS-off and reduced-motion readers.

**Architecture:** A small boot module in `Base.astro` waits for idle, skips everything under reduced motion, and dynamically imports the harness plus one module per `[data-scene][data-animate]` on the page. The harness owns GSAP, ScrollTrigger and `gsap.matchMedia`: each scene module only builds a paused timeline whose progress 1 is the still frame, and the harness attaches a ScrollTrigger from one pure `triggerConfig` table, so "no pinning under 768px" and reduced-motion reverts live in one place. View transitions are CSS only.

**Tech Stack:** Node 26, Python 3.15 (else 3.14), Astro 7, TypeScript (7 if `astro check` supports it, else 6), GSAP 3.15 (core + ScrollTrigger; SplitText and Flip are allowed but not needed in this phase), Canvas 2D, CSS view transitions, Vitest, Playwright, axe, Lighthouse CI.

**Spec:** `docs/superpowers/specs/2026-12-09-site-rewrite-design.md` (Frontend, Tests, Delivery order phase 2). Scene intent: the owner's private brief, sections "The idea", "Design tokens" (type moves) and "Scenes (top to bottom)" 1 to 5 and "Mobile"; the lead gives its absolute path. Never copy employer or case-study specifics from it into code, tests, comments or content.

## Global Constraints

Task 1 replaces the phase 0 "Node 24, Python 3.12" floor with Node 26 and the Python version Task 1 lands; after it, every phase 0 and phase 1 constraint still binds (see `docs/superpowers/plans/2026-12-09-phase-1-static-site.md`, Global Constraints, and the ledger rulings R1 to R25). The ones workers trip on:

- The repo is public. No employer, customer or internal product names anywhere, including example content, tests, comments and commit messages.
- Before writing code against GSAP, Astro, Playwright or Lighthouse CI APIs, check current docs through Context7. Verified for this plan (2026-12-09): `gsap` 3.15.1 on npm, license "Standard 'no charge' license" (all plugins free, including SplitText); plugins import from subpaths (`gsap/ScrollTrigger`, `gsap/SplitText`, `gsap/Flip`) and need `gsap.registerPlugin`; `gsap.matchMedia().add(conditions, handler)` reverts everything created in the handler when its conditions stop matching; pinning wraps the pinned element in a `div.pin-spacer`; numeric `scrub` is catch-up seconds; Playwright `webServer.gracefulShutdown: { signal, timeout }` signals the process group.
- **GSAP only.** No other animation, smooth-scroll or router library (no Motion, no Lenis, no anime, no client router). Small interactions use CSS transitions. No Web Animations API calls (`.animate(`) and no raw `requestAnimationFrame` in `src/`; the hero loop uses `gsap.ticker`.
- **Animate only `transform`, `opacity` and, on the hero name only, `wdth`** (as the `--name-stretch` custom property). No `stroke-dashoffset`, `d`, `clip-path`, color or size tweens. Canvas redraws are allowed for the hero signal only.
- **Every scene has a still final frame.** A scene timeline at progress 1 renders exactly the phase 1 markup's computed `opacity` and `transform`. Elements that exist only for motion carry `data-motion-only` or sit at `opacity: 0` in the still frame's CSS.
- **No pinning under 768px.** Phones get the scenes as a vertical sequence of still frames with small inline scrubs. Work-page visuals pin only from 1024px (their two-column breakpoint).
- **`prefers-reduced-motion: reduce`** loads no GSAP at all and shows every still frame with the signal stopped. Switching it on mid-session reverts every scene to its still frame.
- **Scenes load after first paint.** GSAP, the canvas signal and each scene are dynamic imports started on idle. The prerendered still frame (the hero name) is the LCP element.
- **Budgets.** Every route's total JS, lazy chunks included, at most 90 KB gzip. A route's initial JS (HTML entry scripts plus their static imports and inline scripts) at most 5 KB gzip. No render-blocking JS. Lighthouse mobile: performance, accessibility, best-practices at least 0.95 (error); CLS at most 0.02 (error); LCP at most 1500 ms (warn). `LAZY_EXCLUDE` stays empty; it is reserved for phase 3.
- **No client framework.** Scenes are plain TypeScript modules. React is reserved by the spec for the phase 3 ask box and terminal islands; phase 2 adds no React. Text and links never animate; only `aria-hidden` decoration does, so axe and readers always see full-contrast copy.
- Comments explain why, never what. Doc comment at most 4 lines, inline at most 2, file header at most 6.
- Workers run e2e with their own `E2E_PORT` from 4500 to 4599 (each task's steps name one; Task 1 uses 4500), never 4321. Worktrees without another wave's content build against `CONTENT_DIR=tests/fixtures/content`; the lead re-runs both real builds after each merge.
- Commit locally after each task: subject plus one tight paragraph. Never push, never merge.

## Review Focus

1. A reader deep-links or reloads mid-page on desktop (`/#experience`, `/#work`): pin spacers inserted above the viewport must not strand them; the anchored heading stays in the viewport after the harness starts. (Task 3)
2. A keyboard user tabs into an animated scene before scrolling to it (a career band link at progress 0): the focused link is visible at its still-frame size within one second. (Task 3 harness rule, Task 6 test)
3. Reduced motion switched on mid-session: pins, canvas and inline styles are gone, every scene matches its no-JS frame, the name is at 125%. (Tasks 3, 4)
4. A short desktop viewport (1280 by 600) where a scene section is taller than the viewport less 96px: that section scrubs inline instead of pinning, nothing is clipped, nothing overflows. (Task 3)
5. The GSAP chunk fails to load (offline after first paint): `html[data-motion="off"]`, every still frame visible, the hero name at 125%, no console error beyond the failed request. (Tasks 3, 4)

---

## Motion Design

The line is the only thing that moves. Each scene's timeline runs from a start state to the phase 1 still frame; scroll scrubs it with 0.6 s catch-up.

| Scene | Root | ≥ 768 | < 768 | Timeline (0 → 1) |
| --- | --- | --- | --- | --- |
| 1 Hero signal | `[data-scene=signal]` on `/` | live canvas; name `--name-stretch` 75 → 125 and canvas amplitude 1 → 0.35 scrubbed from scroll 0 until the signal figure's bottom leaves the top | live canvas, name stays 125 | not scroll-pinned |
| 2 Signal to state | `[data-scene=state]` | section pinned for 150% of the viewport | inline scrub | noise path visible, then squashed flat (`scaleY` 1 → 0.15) and faded; step path fades in; strip segments grow `scaleX` 0 → 1 from the left in order |
| 3 State to career | `[data-scene=career]` on `/` | section pinned for 150% | inline scrub | bands (wide) or track fills (narrow) grow `scaleX` 0 → 1 from the left in chronological order; each label fades in after its band; promotion ticks grow `scaleY` 0 → 1; year axis fades in last |
| 4 Agents | `[data-scene=agents]` on `/` and `/agents` | section pinned for 300% | inline scrub | six equal stages; at stage k the graph elements with `data-stage=k` go `opacity` 0 → 1 and `scale` 0.4 → 1; a decorative indicator beside stage k fades in, then out when k + 1 starts (the last fades out at 1) |
| 5 Work visual | `[data-scene=work]` on `/work/*` | from 1024 the visual pins beside the body until the body's bottom | inline scrub on the visual | groups `[data-step=k]` fade in at step k; `[data-step-out=k]` fade out at step k |

Hero intro: when the harness starts with the hero in view, the canvas line draws in from the left over 1.2 s (`power2.out`), then streams live: new samples enter at the right at 30 samples per second. The canvas pauses when off screen or the tab is hidden. Not animated in phase 2: the `/about` career scene, home `WorkFeature` visuals and the 404 frame.

Trigger table (the only source of pin rules; Task 3 implements it as `triggerConfig`):

| Kind | Condition | pin | pinSpacing | start | end |
| --- | --- | --- | --- | --- | --- |
| `hero` | any | no | no | `0` | `"bottom top"` |
| `pinned` | desktop and pin target height ≤ viewport height − 96 | yes | yes | `"top top"` | `"+=" + length × 100 + "%"` (length default 1.5) |
| `pinned` | otherwise | no | no | `"top 85%"` | `"top 35%"` |
| `inline` | any | no | no | `"top 85%"` | `"top 35%"` |
| `aside` | wide (≥ 1024) | yes | no | `"top top+=96"` | `"bottom bottom"` |
| `aside` | otherwise | no | no | `"top 85%"` | `"bottom 35%"` |

`scrub` is `0.6` in every row.

## File Structure

```
web/
  src/scenes/types.ts        SceneName, Mode, TriggerKind, SceneContext, Motion, SceneModule
  src/scenes/triggers.ts     MEDIA, SCRUB, triggerConfig (pure)
  src/scenes/boot.ts         scenesToLoad, whenIdle, boot (entry, imported by Base)
  src/scenes/harness.ts      startHarness: GSAP, matchMedia, ScrollTrigger, html[data-motion]
  src/scenes/{signal,state,career,agents,work}.ts   one SceneModule each
  scripts/e2e-server.mjs     Playwright webServer wrapper that dies with the runner
  tests/e2e/helpers/motion.ts   shared e2e helpers
  tests/e2e/{motion,scene-hero,scene-state,scene-career,scene-agents,scene-work,transitions,perf}.spec.ts
  tests/unit/{triggers,boot,deps,e2e-server,scene-state,scene-career,scene-agents}.test.ts
content/example/work/line-status-board.md   new, not featured, visual machine-state
```

## Order

Each wave runs in parallel worktrees with the file claims listed per task; claims inside a wave are disjoint. No task edits `tests/unit/scenes.test.ts`: phase 1 still-frame assertions must keep passing untouched.

- Wave 0: Task 1 alone (toolchain upgrade; every later task builds on it).
- Wave 1: Tasks 2, 3.
- Wave 2: Tasks 4, 5, 6, 7, 8.
- Wave 3: Tasks 9, 10, 11.

Carried forward (binding): the phase 1 final review's "defer to phase 2" items are folded as follows. Orphaned `astro preview`, T11-1, T11-3: Task 2. T3-1: Task 4. T4-6: Task 5. T3-3, T4-1: Task 6. T7-1, T2-2: Task 8. T1-2: Task 9 (it owns `global.css` in wave 3). T4-5 (thin scene coverage): each scene task's unit file. T1-5, T2-1, T3-4, T3-5, phase 0 T4-1, T4-3, T4-5: Task 11. T8-4 is closed by the phase 1 final fix (band slugs drive about ids, band-link e2e).

## Shared Interfaces

```ts
// src/scenes/types.ts (Task 3)
import type { gsap } from "gsap";
export type SceneName = "signal" | "state" | "career" | "agents" | "work";
export type Mode = "desktop" | "mobile";
export type TriggerKind = "hero" | "pinned" | "inline" | "aside";
export interface SceneContext { gsap: typeof gsap; mode: Mode; wide: boolean }
export interface Motion {
  timeline: gsap.core.Timeline;  // paused; progress 1 renders the still frame
  kind: TriggerKind;
  trigger?: Element;             // default: the scene root
  pinTarget?: Element;           // default: root.closest("section") ?? root
  length?: number;               // pinned scroll length in viewport heights, default 1.5
  cleanup?: () => void;          // non-GSAP resources (ticker listeners, observers, canvas)
}
export interface SceneModule { mount(root: HTMLElement, ctx: SceneContext): Motion }

// src/scenes/triggers.ts (Task 3), pure
export const SCRUB = 0.6;
export const MEDIA = {
  desktop: "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
  mobile: "(max-width: 767.98px) and (prefers-reduced-motion: no-preference)",
  wide: "(min-width: 1024px)",
} as const;
export type TriggerVars = { pin: boolean; pinSpacing: boolean; start: string | number; end: string; scrub: number };
export function triggerConfig(o: { kind: TriggerKind; mode: Mode; wide: boolean;
  pinHeight: number; viewportHeight: number; length?: number }): TriggerVars;

// src/scenes/boot.ts (Task 3)
export function scenesToLoad(roots: { getAttribute(n: string): string | null }[], reduced: boolean): SceneName[];
export function whenIdle(win: { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown;
  setTimeout: (cb: () => void, ms: number) => unknown }, fn: () => void): void;
export function boot(): void;   // browser entry

// src/scenes/harness.ts (Task 3)
export function startHarness(roots: HTMLElement[], modules: Partial<Record<SceneName, SceneModule>>): void;

// Each scene file exports: export const scene: SceneModule
```

DOM contract:

- `html[data-motion="desktop" | "mobile"]` while the harness runs; removed on revert; `"off"` when boot fails to load the harness or a scene. CSS keys motion-only start states on it.
- Scene roots keep phase 1's `data-scene` and `data-frame="final"`; animated placements add `data-animate`. Components take `animate?: boolean` (default false). The work page's `.visual` wrapper becomes a scene root: `data-scene="work" data-frame="final" data-animate`.
- `data-motion-only` marks JS-created or motion-only nodes (the hero canvas, the agents stage indicators).
- `data-stage="1".."6"` on agent graph elements and stage `li`s; `data-step`, `data-step-out` on work visual groups.

Library additions (pure):

```ts
// lib/signal.ts (Task 4)
signalStream(seed: number, o?: { amplitude?: number }): () => number   // endless; same mix as signalSamples, periods 320/9 and 320/23 samples
// lib/timeline.ts (Task 6)
promoOffset(promoFrac: number, band: { startFrac: number; endFrac: number }): number   // percent 0..100 within the band; 0 for a zero-width band
// lib/graph.ts (Task 7)
stageOf(p: Pt, marks: { n: number; x: number; y: number }[], orientation: "horizontal" | "vertical"): number   // last mark at or before p on the main axis, min 1
```

Shared e2e helpers (`tests/e2e/helpers/motion.ts`, Task 3):

```ts
waitForMotion(page: Page, mode: "desktop" | "mobile"): Promise<void>          // html[data-motion] equals mode, 10 s timeout
jsResources(page: Page): Promise<string[]>                                    // sorted pathnames of loaded .js resources
scrollThrough(page: Page): Promise<void>                                      // 300px wheel steps to the bottom, then 1 s settle
frameSnapshot(root: Locator): Promise<{ opacity: string; transform: string }[]>  // root and descendants minus canvas and [data-motion-only]; identity matrices and transform attributes normalize to "none"
layoutShift(page: Page): Promise<number>                                      // buffered layout-shift sum, entries with hadRecentInput excluded
```

---

### Task 1: Upgrade the toolchain

Lead ruling (owner request): this runs alone before any motion work.

**Files:**
- Modify: `.github/workflows/ci.yml` (`node-version`, `python-version`), `web/Dockerfile` (build stage `node:26-bookworm-slim`, verified to exist), `web/package.json` (`engines.node` `>=26`; `@lhci/cli` `^0.17`; `typescript` only per Step 4), `web/package-lock.json`, `compose.dev.yml` (`node:26-alpine`; the uv image tag for the chosen Python), `api/pyproject.toml` (`requires-python`, plus any ruff `target-version`), `api/.python-version`, `api/Dockerfile` (both stages), `api/uv.lock`
- Test: no new test files. The gate is the full existing suite on the new toolchain, and the red step proves each version check bites.

**Interfaces:**
- Consumes: phase 1 at `a668367`.
- Produces: Node 26 and Python `3.15` (else `3.14`) everywhere a version is pinned; current lockfiles within majors. Later tasks run on this toolchain; `gsap` is added in Task 3, not here.

- [ ] **Step 1: Pick the Python version.** For each dependency in `api/uv.lock`, check through Context7 or PyPI (`uv pip compile --python-version 3.15` in a scratch dir) that it ships wheels or pure-Python builds for 3.15. Also check that both images exist: `ghcr.io/astral-sh/uv:python3.15-trixie-slim` and `python:3.15-slim-trixie` (`docker manifest inspect`). If anything is missing, use 3.14 and name the blocker in the report.
- [ ] **Step 2: Red first.** Set `engines.node` to `>=26` and run `node -v` and `npm ci` under Node 24 (`npx -y node@24 -v` if needed). Expected: npm warns `EBADENGINE`. Set `requires-python` to `>=3.15,<3.16` (or 3.14) and run `uv sync --python 3.12 --frozen`. Expected: uv refuses the interpreter. Record both outputs.
- [ ] **Step 3: Bump the pins.** Make every edit in Files. Pin CI to `node-version: 26` and the chosen `python-version`. Run `cd api && uv lock --upgrade && uv sync`. Run `cd web && npm update` (within majors) and `npm i -D @lhci/cli@^0.17`. Check `@lhci/cli` 0.17's config and Chrome flags in Context7; `lighthouserc.cjs` changes only if the docs require it.
- [ ] **Step 4: TypeScript 7, conditionally.** Check in Context7 whether `@astrojs/check` and `astro check` support TypeScript 7. If they do, `npm i -D typescript@^7` and run `npm run check`. Keep 7 only if it exits 0 with no new suppressions. Otherwise revert to `^6` and state in the report and the commit body why.
- [ ] **Step 5: Gates, Node 26.** From `web/`: `npm ci && npx playwright install --with-deps chromium && npm run check && npm test`. Then `E2E_PORT=4500 npm run e2e` and `CONTENT_SET=real E2E_PORT=4501 npx playwright test`. Then for each set, `CONTENT_SET=<set> npm run build && npm run budget && npm run lhci`. Expected: everything passes with the same counts as at `a668367`; `resume.pdf` is 1 page for both sets.
- [ ] **Step 6: Gates, Python.** From `api/`: `uv run ruff check && uv run ruff format --check && uv run pytest`. Expected: all pass. Fix only what the new Python or the updated locks break, and list each fix.
- [ ] **Step 7: Image smoke.** From the repo root, build both images with `CONTENT_SET=example` as `ghcr.io/bogderp/site-{web,api}:local`. Then run `IMAGE_TAG=local WEB_PORT=8093 SITE_ENV=local docker compose -p t1smoke -f deploy/site.compose.yml up -d --wait && deploy/smoke.sh http://127.0.0.1:8093`. Expected: every line `ok`. Report both image sizes and `docker stats --no-stream` memory (web under 20 MB, api under 128 MB), then `docker compose -p t1smoke -f deploy/site.compose.yml down`.
- [ ] **Step 8:** Run `actionlint` if available. Run `git grep -nE "node:?24|python:?3\.12|python3\.12|3\.12\"" -- ':!docs' ':!*.lock'`. Expected: no remaining pins.
- [ ] **Step 9:** Commit: `Upgrade to Node 26 and Python <version>; refresh locks`. Put the TypeScript decision and any Python blocker in the body.

### Task 2: E2E server lifecycle and budget tooling

**Files:**
- Create: `web/scripts/e2e-server.mjs`, `web/tests/unit/e2e-server.test.ts`
- Modify: `web/playwright.config.ts`, `web/scripts/budget-lib.mjs`, `web/scripts/check-budget.mjs`, `web/tests/unit/budget.test.ts`

**Interfaces:**
- Consumes: phase 1 `budget-lib.mjs` (`scriptsInHtml`, `reachableChunks`, `htmlRoutes`, `LAZY_EXCLUDE`).
- Produces: `staticChunks(entries: string[], read: (p: string) => string | undefined): string[]` (static `import … from "x"` and `import "x"` only); `parseBudget(value: string | undefined, fallback: number): number` (throws `BUDGET_KB must be a positive number, got "<value>"` on non-finite or ≤ 0); `scriptsInHtml` accepts single- or double-quoted attributes; `check-budget.mjs` prints `/  initial 2.1 KB, total 61.3 KB gzip` per route and exits 1 naming routes over `BUDGET_KB` (default 90) total or `INITIAL_KB` (default 5) initial. Playwright's webServer never outlives the runner.

- [ ] **Step 1: Write failing unit tests.** In `budget.test.ts`:

```ts
it("follows only static imports for the initial graph", () => {
  const files = { "/_astro/b.js": 'import"./c.js";const m=()=>import("./d.js")', "/_astro/c.js": 'export{x}from"./e.js"', "/_astro/d.js": "", "/_astro/e.js": "" };
  expect(staticChunks(["/_astro/b.js"], (p) => files[p]).sort()).toEqual(["/_astro/b.js", "/_astro/c.js", "/_astro/e.js"]);
});
it("reads single-quoted attributes", () =>
  expect(scriptsInHtml("<script type='module' src='/_astro/a.js'></script>")).toEqual(["/_astro/a.js"]));
it.each(["abc", "0", "-5", ""])("rejects BUDGET_KB=%j", (v) => expect(() => parseBudget(v, 90)).toThrow(/positive number/));
it("defaults an unset budget", () => expect(parseBudget(undefined, 90)).toBe(90));
```

In `e2e-server.test.ts` (spawn `node scripts/e2e-server.mjs --watch-pid <pid> -- <cmd…>`; the wrapper prints `child <pid>` on its first stdout line):

```ts
it("stops its child and exits 0 when the watched process dies", async () => {
  const watched = spawn("sleep", ["1"]);
  const { code, childPid } = await runWrapper(watched.pid!, [process.execPath, "-e", "setInterval(()=>{},1e3)"], { within: 5000 });
  expect(code).toBe(0);
  expect(() => process.kill(childPid, 0)).toThrow(/ESRCH/);
});
it("forwards SIGTERM to its child", ...);           // send SIGTERM to the wrapper; both gone within 3 s
it("exits with the child's code when the child exits first", ...);  // child `process.exit(3)` -> wrapper exits 3
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/budget.test.ts tests/unit/e2e-server.test.ts`. Expected: FAIL (`staticChunks` not exported; wrapper missing).
- [ ] **Step 3: Implement** `staticChunks`, `parseBudget` and the quote fix in `budget-lib.mjs`; the initial and total lines in `check-budget.mjs` (initial = inline scripts plus `staticChunks` of the HTML's entries). `e2e-server.mjs`: spawn the command after `--` with inherited stdio except stdout's first line; poll `process.kill(watchPid, 0)` every 500 ms; on ESRCH, SIGTERM, SIGINT or SIGHUP, send SIGTERM to the child, SIGKILL after 3 s, then exit.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Prove the orphan, red first.** On the unchanged config: start `E2E_PORT=4510 npx playwright test tests/e2e/layout.spec.ts --project=w375` in the background, wait until `lsof -nP -iTCP:4510 -sTCP:LISTEN` shows a listener, `kill -9` the Playwright runner pid, wait 5 s, run the `lsof` again. Expected: a listener is still there (the orphan). Kill it.
- [ ] **Step 6: `playwright.config.ts`.** `webServer.command`: `` `npm run build && node scripts/e2e-server.mjs --watch-pid $PPID -- node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port ${port}` `` (in `sh -c`, `$PPID` is the Playwright runner), `env` adds `ASTRO_TELEMETRY_DISABLED: "1"`, `gracefulShutdown: { signal: "SIGTERM", timeout: 5000 }`. Leave the `preview` npm script alone.
- [ ] **Step 7:** Repeat Step 5 with the new config. Expected: no listener after 5 s. Then run `E2E_PORT=4510 npx playwright test tests/e2e/layout.spec.ts` to completion and `lsof` again. Expected: all pass; no listener.
- [ ] **Step 8:** Run `cd web && npm run check && npm test && CONTENT_SET=example npm run build && npm run budget && BUDGET_KB=abc npm run budget; echo "exit $?"`. Expected: 0 errors; all pass; every route listed with `initial` about 1.1 KB and `total` about 1.1 KB; the last run prints the positive-number error and `exit 1`.
- [ ] **Step 9:** Commit: `Kill the e2e preview with its runner; budget initial JS`.

### Task 3: Scene harness

**Files:**
- Create: `web/src/scenes/types.ts`, `triggers.ts`, `boot.ts`, `harness.ts`, and stubs `signal.ts`, `state.ts`, `career.ts`, `agents.ts`, `work.ts`; `web/tests/unit/triggers.test.ts`, `boot.test.ts`, `deps.test.ts`; `web/tests/e2e/helpers/motion.ts`, `web/tests/e2e/motion.spec.ts`
- Modify: `web/package.json`, `web/package-lock.json` (dependency `gsap` `^3.15.1`), `web/src/layouts/Base.astro` (one `<script>`), `web/src/components/scenes/SignalScene.astro`, `StateScene.astro`, `CareerScene.astro`, `AgentGraph.astro` (`animate` prop only), `web/src/pages/index.astro`, `web/src/pages/agents.astro` (pass `animate`), `web/src/pages/work/[slug].astro` (scene attributes on `.visual`; sticky only without motion), `web/tests/e2e/static.spec.ts` (the script-set test only)

**Interfaces:**
- Consumes: phase 1 scene roots and pages; Task 2's `E2E_PORT` plumbing.
- Produces: everything in Shared Interfaces under `src/scenes/` and the e2e helpers; stub scenes with the kinds wave 2 keeps: signal `hero`, state `pinned`, career `pinned`, agents `pinned` with `length: 3`, work `aside` with `trigger` = the sibling `.body`. Each stub returns an empty paused timeline.

- [ ] **Step 1: Write failing unit tests.** `triggers.test.ts`:

```ts
const base = { pinHeight: 500, viewportHeight: 900, wide: true };
it.each(["hero", "pinned", "inline", "aside"] as const)("never pins %s on mobile", (kind) =>
  expect(triggerConfig({ ...base, kind, mode: "mobile", wide: false }).pin).toBe(false));
it("pins a scene that fits on desktop", () =>
  expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop" })).toEqual({ pin: true, pinSpacing: true, start: "top top", end: "+=150%", scrub: 0.6 }));
it("scrubs inline when the section is taller than the viewport less 96px", () =>
  expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop", pinHeight: 805 })).toEqual({ pin: false, pinSpacing: false, start: "top 85%", end: "top 35%", scrub: 0.6 }));
it("uses the scene's pin length", () => expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop", length: 3 }).end).toBe("+=300%"));
it("pins an aside only from 1024", () => {
  expect(triggerConfig({ ...base, kind: "aside", mode: "desktop" })).toEqual({ pin: true, pinSpacing: false, start: "top top+=96", end: "bottom bottom", scrub: 0.6 });
  expect(triggerConfig({ ...base, kind: "aside", mode: "desktop", wide: false }).pin).toBe(false);
});
it("never pins the hero", () => expect(triggerConfig({ ...base, kind: "hero", mode: "desktop" })).toMatchObject({ pin: false, start: 0, end: "bottom top" }));
it("gates both modes on no-preference", () => {
  expect(MEDIA.desktop).toContain("prefers-reduced-motion: no-preference");
  expect(MEDIA.mobile).toContain("prefers-reduced-motion: no-preference");
});
```

`boot.test.ts`:

```ts
const el = (scene: string, animate = true) => ({ getAttribute: (n: string) => (n === "data-scene" ? scene : n === "data-animate" && animate ? "" : null) });
it("loads each animated known scene once, in DOM order", () =>
  expect(scenesToLoad([el("state"), el("signal"), el("state"), el("career", false), el("off-piste")], false)).toEqual(["state", "signal"]));
it("loads nothing under reduced motion", () => expect(scenesToLoad([el("signal")], true)).toEqual([]));
it("waits for idle", () => {
  const calls: string[] = []; let idle!: () => void;
  whenIdle({ requestIdleCallback: (cb) => { idle = cb; }, setTimeout: () => calls.push("timeout") }, () => calls.push("run"));
  expect(calls).toEqual([]); idle(); expect(calls).toEqual(["run"]);
});
it("falls back to a 200 ms timeout without requestIdleCallback", ...);   // setTimeout called with 200
```

`deps.test.ts` (reads `package.json` and walks `src/`):

```ts
it("ships only the allowed runtime dependencies", () =>
  expect(Object.keys(pkg.dependencies).sort()).toEqual(["@tailwindcss/vite", "astro", "gsap", "marked", "tailwindcss"]));
it("uses no Web Animations API or raw animation frames", () => {
  for (const [file, src] of sources) expect(src, file).not.toMatch(/\.animate\(|requestAnimationFrame/);
});
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/triggers.test.ts tests/unit/boot.test.ts tests/unit/deps.test.ts`. Expected: FAIL (modules missing, `gsap` absent).
- [ ] **Step 3: Implement** `types.ts`, `triggers.ts` (the trigger table in Motion Design), `boot.ts`, `harness.ts`, the five stubs, and `npm i gsap@^3.15.1`.
  - `boot()`: `whenIdle(window, …)` with `requestIdleCallback` timeout 2000. If `matchMedia("(prefers-reduced-motion: reduce)")` matches, add a one-shot `change` listener that boots when it stops matching, and return. Otherwise collect `document.querySelectorAll("[data-scene][data-animate]")`, `scenesToLoad`, and `Promise.all` of `import("./harness")` and each scene loader (`() => import("./state").then((m) => m.scene)`). On rejection set `html[data-motion="off"]` and stop.
  - `startHarness`: register ScrollTrigger; `gsap.matchMedia().add(MEDIA, (ctx) => …)`. Return early unless `desktop` or `mobile` matched (the `wide` query alone can fire the handler). Set `html[data-motion]`, mount every root, compute `triggerConfig` from the pin target's `offsetHeight` and `innerHeight`, `ScrollTrigger.create({ animation: motion.timeline, trigger, pin: cfg.pin ? pinTarget : false, … })`. Then `ScrollTrigger.refresh()` and, if `location.hash` names an element, `scrollIntoView()` it. Add a `focusin` listener per root: when focus lands inside a scene whose trigger is not past its end, `window.scrollTo(0, st.end)` so the focused content shows at its still frame. The cleanup returned to matchMedia runs each `motion.cleanup` and removes `data-motion` and the listeners.
  - Footgun: `body { container-type: inline-size }` may make `body` the containing block for `position: fixed`, which breaks pinning. The pin-holds test catches it. If it fails, move the query container off `body` (keep `100cqw` bleeds working) rather than using `pinReparent`.
  - Footgun: GSAP may write SVG transforms to the `transform` attribute; the helpers compare both the attribute and computed style.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Mark animated placements.** Add `animate?: boolean` to the four scene components, rendering `data-animate` when true. Pass `animate` on `/` for the signal, state, career and agents scenes and on `/agents` for the full graph. Leave `/about`'s career scene, `WorkFeature` and 404 unmarked. In `work/[slug].astro`, give `.visual` `data-scene="work" data-frame="final" data-animate`, and scope the existing `position: sticky; top: 96px` to `:root:not([data-motion="desktop"]) .visual`. In `Base.astro`: `<script>import { boot } from "../scenes/boot"; boot();</script>`.
- [ ] **Step 6: Write `helpers/motion.ts`** per Shared Interfaces and **`motion.spec.ts`**:

```ts
test("the harness reports the mode for the width", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
});
test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("loads no GSAP: / fetches exactly the scripts /about fetches", async ({ page }) => {
    await page.goto("/about"); await page.waitForTimeout(2500); const about = await jsResources(page);
    await page.goto("/"); await page.waitForTimeout(2500);
    expect(await jsResources(page)).toEqual(about);
    expect(await page.locator("html").getAttribute("data-motion")).toBeNull();
  });
});
test("pins only from 768", async ({ page }, info) => {   // also setViewportSize 767 then 768 inside one test
  await page.goto("/"); await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
  await expect(page.locator(".pin-spacer")).toHaveCount(info.project.name === "w375" ? 0 : 3);
});
test("a pinned section holds still while scrolling through its pin", ...);   // w1440: scroll to #state-section's spacer top + 200, then + 400; section top equal within 1px
test("switching reduced motion on mid-session reverts every scene", ...);   // emulateMedia({ reducedMotion: "reduce" }) -> no data-motion, 0 .pin-spacer, frameSnapshot equals the JS-off snapshot per scene
test("crossing 768 rebuilds without stale pins", ...);                       // 1440 -> 767: 0 .pin-spacer, mode mobile; -> 1024: 3 spacers, no horizontal overflow
test("a deep link keeps its target in view", ...);                          // w1440 goto /#experience; after waitForMotion, #experience bounding top within [0, innerHeight)
test("a short viewport scrubs tall sections inline", ...);                   // 1280x600: no .pin-spacer wraps a section taller than 504px; no overflow
test("a failed harness load leaves the still frames", ...);                  // page.route("**/harness*.js", r => r.abort()): data-motion "off"; every [data-scene] visible with data-frame final
test("scrolled-past scenes rest on their still frames", ...);               // for every [data-animate] except signal: scrollThrough, frameSnapshot equals the snapshot from a javaScriptEnabled:false context
test("scenes animate only transform and opacity", ...);                     // MutationObserver on style and transform attributes of [data-animate] descendants during scrollThrough; changed properties ⊆ transform, opacity, transform-origin, translate, scale, rotate
test("nothing moves once scrolling stops", ...);                            // after scrollThrough, two frameSnapshots of every [data-animate] except signal 500 ms apart are equal
```

Update the static.spec script-set test so every Base route loads the same entry scripts as `/` (at most 2) and `/print/resume` loads none.

- [ ] **Step 7:** Run `cd web && E2E_PORT=4520 npx playwright test tests/e2e/motion.spec.ts tests/e2e/static.spec.ts tests/e2e/home.spec.ts tests/e2e/work.spec.ts && npm run check && npm test`. Expected: all pass; 0 errors; `scenes.test.ts` untouched and passing.
- [ ] **Step 8:** Run `npm run build && npm run budget`. Expected: every route `initial` under 5 KB; `total` under 90 KB (about 50 KB with GSAP core and ScrollTrigger). Report both numbers for `/`.
- [ ] **Step 9:** Commit: `Add the lazy scene harness on GSAP and ScrollTrigger`.

### Task 4: Hero signal canvas and the widening name

**Files:**
- Modify: `web/src/scenes/signal.ts` (replace stub), `web/src/lib/signal.ts`, `web/src/components/scenes/SignalScene.astro`, `web/src/pages/index.astro` (hero name CSS and one `noscript`), `web/tests/unit/signal.test.ts`, `web/tests/e2e/home.spec.ts` (name test only)
- Create: `web/tests/e2e/scene-hero.spec.ts`

**Interfaces:**
- Consumes: Task 3 `SceneModule`, `Motion` (`kind: "hero"`), helpers; phase 1 `signalSamples`, R19 sparse path.
- Produces: `signalStream`; the live canvas (`canvas[data-motion-only]` inside `.trace-box`); hero name driven by `--name-stretch`.

- [ ] **Step 1: Write failing unit tests** in `signal.test.ts`:

```ts
it("streams deterministically per seed", () => {
  const a = signalStream(5), b = signalStream(5);
  expect(Array.from({ length: 50 }, a)).toEqual(Array.from({ length: 50 }, b));
});
it("streams within the amplitude without jumps", () => {
  const s = signalStream(1, { amplitude: 0.8 }); let prev = s();
  for (let i = 0; i < 5000; i++) { const v = s(); expect(Math.abs(v)).toBeLessThanOrEqual(0.8); expect(Math.abs(v - prev)).toBeLessThanOrEqual(0.5); prev = v; }
});
it.each(Array.from({ length: 37 }, (_, i) => i + 4))("state segments keep running at half or more with every state (count %i)", (count) => {
  const s = stateSegments({ seed: 7, count });
  expect(s.filter((x) => x.state === "running").reduce((n, x) => n + x.end - x.start, 0)).toBeGreaterThanOrEqual(0.5);
  expect(new Set(s.map((x) => x.state)).size).toBe(3);
});
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/signal.test.ts`. Expected: FAIL (`signalStream` missing; small counts fail, T3-1).
- [ ] **Step 3: Implement** `signalStream`. Fix `stateSegments` so the forced idle and down cells never take running below `ceil(count / 2)`; the count-24 output the still frames use must not change (the phase 1 tests pin it).
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass, phase 1 signal tests included.
- [ ] **Step 5: Write failing e2e** `scene-hero.spec.ts`:

```ts
test("a live canvas replaces the trace with motion on", async ({ page }, info) => {
  await page.goto("/"); await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
  const canvas = page.locator('[data-scene="signal"] canvas[data-motion-only]');
  await expect(canvas).toHaveCount(1);
  const a = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL()); await page.waitForTimeout(300);
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(a);
  const [cb, sb] = [await canvas.boundingBox(), await page.locator('[data-scene="signal"] svg.trace').boundingBox()];
  expect(Math.abs(cb!.height - sb!.height)).toBeLessThanOrEqual(1);
});
test("the canvas stops when scrolled away", ...);           // scroll to bottom; two toDataURL 300 ms apart are equal
test("reduced motion and no JS keep the SVG trace", ...);    // both: 0 canvas, svg.trace opacity "1"
test("the name starts condensed and widens past the hero on desktop", async ({ page }, info) => {
  test.skip(info.project.name === "w375");
  await page.goto("/"); await waitForMotion(page, "desktop");
  const stretch = () => page.locator("h1.name").evaluate((e) => getComputedStyle(e).fontStretch);
  expect(await stretch()).toBe("75%");
  await page.mouse.wheel(0, 1600); await page.waitForTimeout(1000);
  expect(await stretch()).toBe("125%");
});
test("phones, reduced motion, no JS and a failed load all show the name at 125%", ...);  // w375 motion on; w1440 reduce; w1440 JS off; w1440 harness route aborted
test("widening the name shifts no layout", ...);              // w1440: layoutShift after wheel through the hero < 0.001
test("the name box contains layout and paint", ...);          // getComputedStyle(h1.name).contain includes "layout" and "paint"
test("the canvas draws in the scheme's foreground", ...);     // emulate dark; a non-transparent pixel on the middle row is within 8 of rgb(236,238,236)
```

- [ ] **Step 6:** Run `cd web && E2E_PORT=4530 npx playwright test tests/e2e/scene-hero.spec.ts`. Expected: FAIL (no canvas; name 125% at the top).
- [ ] **Step 7: Implement.**
  - `SignalScene.astro`: wrap `svg.trace` in `<div class="trace-box">` (`position: relative`, same heights as the trace) so the canvas overlays it with `position: absolute; inset: 0`. The phase 1 scene tests must still pass.
  - `index.astro`: `.name { font-stretch: calc(var(--name-stretch, 125) * 1%); contain: layout paint; }`. Paint containment clips descenders at line-height 0.92, so pad the block and cancel it with equal negative margins, then check "Bogdan" at 132px by screenshot. `@media (min-width: 768px) and (prefers-reduced-motion: no-preference) { :root:not([data-motion="off"]) .name { --name-stretch: 75; } }`. JS-off readers get the still frame from `<noscript><style is:inline>.hero .name{--name-stretch:125 !important}</style></noscript>`. `is:inline` stops Astro from hoisting and scoping the style out of the `noscript`.
  - `scenes/signal.ts` `mount`: create the canvas at `devicePixelRatio` capped at 2, sized by a `ResizeObserver`. Use 320 points on desktop and 107 on mobile (R19). Read the stroke from `getComputedStyle(root).color` and re-read it on `prefers-color-scheme` change. Draw 2px round joins on a `gsap.ticker` listener; add `IntersectionObserver` and `visibilitychange` pauses. Hide `svg.trace` with `gsap.set(opacity 0)` after the first frame. Run the 1.2 s intro only when the figure is in view at mount. Return a `hero` motion whose timeline tweens `--name-stretch` 75 → 125 on `h1.name` (desktop only) and a plain `{ amp }` object 1 → 0.35, both `ease: "none"`. `cleanup` removes the ticker listener, observers and canvas.
  - `home.spec.ts`: move "the name is a two-line expanded plate" under `test.use({ reducedMotion: "reduce" })`; its assertions do not change.
- [ ] **Step 8:** Run `cd web && E2E_PORT=4530 npx playwright test tests/e2e/scene-hero.spec.ts tests/e2e/home.spec.ts tests/e2e/motion.spec.ts tests/e2e/static.spec.ts && npm test && npm run check`. Expected: all pass; 0 errors.
- [ ] **Step 9:** Commit: `Stream the hero signal on canvas and widen the name with scroll`.

### Task 5: Scene 2, signal becomes state

**Files:**
- Modify: `web/src/scenes/state.ts` (replace stub), `web/src/components/scenes/StateScene.astro`
- Create: `web/tests/unit/scene-state.test.ts`, `web/tests/e2e/scene-state.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`); phase 1 `signalSamples`, `stateSegments`, `stepPath`.
- Produces: StateScene markup with `path.noise` (`opacity: 0` in the still frame), `path.step`, strip spans in segment order.

- [ ] **Step 1: Write failing tests.** `scene-state.test.ts` (container API):

```ts
it("carries a hidden noise path for the flattening", async () => {
  const html = await render(StateScene, {});
  expect(html).toMatch(/<path[^>]*class="[^"]*noise[^"]*"[^>]*d="M0,/);
  expect(html).toMatch(/<path[^>]*class="[^"]*step/);
});
it("renders one strip span per segment in order", ...);   // span count equals stateSegments({ seed: 7, count: 24 }).length; classes follow the segment states
it("marks the root animatable only when asked", ...);     // animate true -> data-animate; default -> absent
it("keeps the legend clear of the bleed", ...);           // T4-6: the legend gets the caption's right padding; no redundant margin-left on .state
```

`scene-state.spec.ts`:

```ts
test("before its scroll range the noise shows and the strip is empty", async ({ page }, info) => {
  await page.goto("/"); await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
  const fig = page.locator('[data-scene="state"]');
  expect(await fig.locator("path.noise").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect(await fig.locator(".strip span").first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeLessThan(0.05);
});
test("past its range it is the still frame", ...);          // scrollThrough; frameSnapshot equals the JS-off snapshot
test("the legend and caption never animate", ...);          // their style attributes stay null throughout scrollThrough
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/scene-state.test.ts && E2E_PORT=4540 npx playwright test tests/e2e/scene-state.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Markup: `path.noise` from `samplesToPath(signalSamples({ seed: 7, count: 320 }), { width: 1600, height: 120 })`, drawn under the step path with the same stroke rules, `opacity: 0`, `transform-box: fill-box; transform-origin: 50% 50%`. Strip spans get `transform-origin: left center`. Timeline in timeline units: at 0, `fromTo` noise `{opacity: 1, scaleY: 1}` to `{scaleY: 0.15, duration: 0.4}`; at 0.3, noise to `opacity: 0` and step `fromTo` `opacity` 0 → 1, each `duration: 0.3`; at 0.5, spans `fromTo` `scaleX` 0 → 1, `duration: 0.1`, `stagger: 0.4 / spans.length`. All `ease: "none"` and `immediateRender: true`, so the start state shows before the range begins. Apply T4-6.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/static.spec.ts` (same port). Expected: all pass; the phase 1 `scenes.test.ts` passes.
- [ ] **Step 5:** Commit: `Scrub the noise flat into machine state`.

### Task 6: Scene 3, state becomes career

**Files:**
- Modify: `web/src/scenes/career.ts` (replace stub), `web/src/components/scenes/CareerScene.astro`, `web/src/lib/timeline.ts`, `web/tests/unit/timeline.test.ts`
- Create: `web/tests/unit/scene-career.test.ts`, `web/tests/e2e/scene-career.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`); phase 1 `careerBands`.
- Produces: `promoOffset`; bands carry `data-order` (chronological index).

- [ ] **Step 1: Write failing tests.** `timeline.test.ts` adds:

```ts
it("places a promotion as a percent of its band", () => expect(promoOffset(0.5, { startFrac: 0.25, endFrac: 0.75 })).toBe(50));
it("puts a promotion at 0 on a zero-width band", () => expect(promoOffset(0.4, { startFrac: 0.4, endFrac: 0.4 })).toBe(0));
it("survives now in January of the first year", () => {   // T3-3
  const { bands, years } = careerBands([{ company: "Acme", title: "Engineer", start: "2026-01", end: null }], { now: "2026-01" });
  for (const n of [bands[0].startFrac, bands[0].endFrac, ...years.map((y) => y.frac)]) expect(Number.isFinite(n)).toBe(true);
});
```

`scene-career.test.ts`: the narrow `<ol>` has one `li` per band, with a notch per promotion at `promoOffset`'s percent (T4-5); wide bands carry `data-order` 0..n-1 in start order; `animate` toggles `data-animate`.

`scene-career.spec.ts`:

```ts
test("bands grow from the left in order, then rest on the still frame", ...);  // before range: first band scaleX < 0.05 (wide at w1440, .fill at w375); scrollThrough; frameSnapshot equals JS off
test("a focused band link is visible at full size", async ({ page }, info) => {   // Review Focus 2
  test.skip(info.project.name !== "w1440");
  await page.goto("/"); await waitForMotion(page, "desktop");
  const link = page.locator('[data-scene="career"] a.band').first();
  await link.focus(); await page.waitForTimeout(1000);
  await expect(link).toBeInViewport();
  expect((await link.boundingBox())!.width).toBeGreaterThan(10);
});
test("/about's career scene never animates", ...);   // no data-animate; style attributes null after scrollThrough
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/timeline.test.ts tests/unit/scene-career.test.ts && E2E_PORT=4550 npx playwright test tests/e2e/scene-career.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `promoOffset` and the `Math.max(1, span)` guard; use `promoOffset` for both promotion expressions in `CareerScene.astro`. Bands and fills get `transform-origin: left center`, ticks `transform-origin: bottom`. Timeline: band i `fromTo` `scaleX` 0 → 1 at `0.7 × i / n`, `duration: 0.3`; its label `fromTo` `opacity` 0 → 1 at the band's end, `duration: 0.1`; its ticks `scaleY` 0 → 1 alongside; years `opacity` 0 → 1 over 0.9 to 1. Build the wide or narrow set by which list is displayed (`offsetParent !== null`); the harness rebuilds at 1024 through the `wide` condition.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/about.spec.ts` (same port). Expected: all pass.
- [ ] **Step 5:** Commit: `Grow career bands from the timeline as the reader scrolls`.

### Task 7: Scene 4, how I build with agents

**Files:**
- Modify: `web/src/scenes/agents.ts` (replace stub), `web/src/components/scenes/AgentGraph.astro`, `web/src/lib/graph.ts`, `web/tests/unit/graph.test.ts`
- Create: `web/tests/unit/scene-agents.test.ts`, `web/tests/e2e/scene-agents.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`, `length: 3`); phase 1 `agentGraph`.
- Produces: `stageOf`; `data-stage` on every commit, review dot, node and branch path, and on each stage `li`; one `span.indicator[data-motion-only][aria-hidden]` per `li` (`opacity: 0` in the still frame).

- [ ] **Step 1: Write failing tests.** `graph.test.ts` adds:

```ts
const g = agentGraph({ branches: 3, stages: 6, orientation: "horizontal", width: 1200, height: 360 });
it("assigns the task node to stage 1 and done to stage 6", () => {
  expect(stageOf(g.nodes.find((n) => n.kind === "task")!, g.stageMarks, "horizontal")).toBe(1);
  expect(stageOf(g.nodes.find((n) => n.kind === "done")!, g.stageMarks, "horizontal")).toBe(6);
});
it("puts every review dot in stage 4", ...);     // both orientations
it("never returns below 1 or above 6", ...);     // points at 0 and at width
```

`scene-agents.test.ts`: every graph `circle` and branch path has `data-stage` in 1..6; six `li[data-stage]` in order; six indicators, all `aria-hidden` and `data-motion-only`; the stage `h3` and `p` carry no `style` (text never animates).

`scene-agents.spec.ts`:

```ts
test("stages reveal in order while pinned", ...);   // w1440: before range, [data-stage="2"] circles opacity < 0.05; scroll to spacer top + 1.5 viewports; stage 3 elements opacity 1, stage 5 < 0.05
test("rests on the still frame with every indicator hidden", ...);   // scrollThrough; frameSnapshot equals JS off on / and /agents
test("stage text stays at full contrast all the way through", ...);  // during scrollThrough, axe color-contrast on [data-scene="agents"] has no violations at three scroll points
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/graph.test.ts tests/unit/scene-agents.test.ts && E2E_PORT=4560 npx playwright test tests/e2e/scene-agents.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `stageOf` (main axis x for horizontal and y for vertical, 0.5-unit tolerance) and the attributes for both SVG orientations. Graph circles get `transform-box: fill-box; transform-origin: center`. Timeline of six 1-unit stages: at k − 1, `[data-stage=k]` graph elements `fromTo` `{opacity: 0, scale: 0.4}` → `{opacity: 1, scale: 1}`, `duration: 0.4`; indicator k `opacity` 0 → 1 at k − 1 and back to 0 at k, `duration: 0.15`. Stage 1 elements (trunk, task) start visible. The indicator is a 3px by 1em bar in `--accent-ink` before the stage number, absolutely positioned so it takes no layout.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/agents.spec.ts tests/e2e/static.spec.ts` (same port). Expected: all pass.
- [ ] **Step 5:** Commit: `Step through the agent graph by stage`.

### Task 8: Pinned case-study visuals

**Files:**
- Modify: `web/src/scenes/work.ts` (replace stub), `web/src/components/work/WorkVisual.astro`, `web/src/components/work/visuals/Briefing.astro`, `Pairing.astro`, `MachineState.astro`, `Pipeline.astro`, `web/tests/unit/work.test.ts`
- Create: `content/example/work/line-status-board.md`, `web/tests/e2e/scene-work.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "aside"`, `trigger` = `.body`); the `.visual` scene root Task 3 added.
- Produces: `data-step` / `data-step-out` groups per visual, with the still frame unchanged.

- [ ] **Step 1: Write failing tests.** `work.test.ts` adds:

```ts
it.each([["briefing", 4], ["pairing", 4], ["machine-state", 4], ["pipeline", 5]] as const)("%s has steps 1 to %i", async (visual, n) => {
  const steps = [...(await render(WorkVisual, { visual, alt: "x" })).matchAll(/data-step="(\d+)"/g)].map((m) => +m[1]);
  expect(new Set(steps)).toEqual(new Set(Array.from({ length: n }, (_, i) => i + 1)));
});
it("crossfades the machine lamp from amber to green", ...);   // one element data-step-out="4" filled var(--color-amber), opacity 0 in CSS; green lamp data-step="4"
it("flags amber and red outside the state visuals", ...);     // T7-2: briefing and pipeline do not match /andon|amber|red|#2e9e5b|#e0a21b|#d64541/i
```

`scene-work.spec.ts`, over every example work page:

```ts
test("the visual pins beside the body from 1024", ...);   // w1440: scroll 600 into .body; .visual top equal at +0 and +400 within 1px; left edge equals its pre-motion left within 1px
test("no pin below 1024", ...);                           // w768 and w375: no .pin-spacer
test("steps arrive in order and end on the still frame", ...);   // before range [data-step="2"] opacity < 0.05; scrollThrough; frameSnapshot equals JS off
test("strokes keep 2px at any width", ...);               // T7-1: a stroked rect's computed vectorEffect is "non-scaling-stroke"
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/work.test.ts && E2E_PORT=4570 npx playwright test tests/e2e/scene-work.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Steps, each a `<g data-step>` around existing shapes:
  - **Briefing:** 1 the heading bar; 2 to 4, each paragraph block with its chip.
  - **Pairing:** 1 the gateway and its rings; 2 the dashed arc; 3 the browser; 4 the check and the green LED fill.
  - **MachineState:** 1 the machine; 2 the strip; 3 the axis; 4 the green lamp. Add an amber lamp at the same spot with `data-step-out="4"` and `opacity: 0` in CSS.
  - **Pipeline:** lane i's new block is step i (1 to 5); labels, old blocks and connectors are always visible.

  `WorkVisual` CSS: `.work-visual * { vector-effect: non-scaling-stroke }`. The `work.ts` timeline gives each step 1 unit. `[data-step=k]` goes `fromTo` `opacity` 0 → 1 at k − 1. `[data-step-out=k]` is `set` to `opacity: 1` at 0, then goes to 0 at k − 1 over 0.5. Add `line-status-board.md`: invented, `visual: machine-state`, `featured: false`, `order: 4`, a `visual_alt`, a summary, a generic stack and two `##` sections (T2-2).
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/work.spec.ts tests/e2e/static.spec.ts tests/e2e/motion.spec.ts` (same port) and `CONTENT_SET=example npm run build`. Expected: all pass; the build lists `/work/line-status-board/`.
- [ ] **Step 5:** Commit: `Pin case-study visuals and step them with the story`.

### Task 9: View transitions

**Files:**
- Modify: `web/src/styles/global.css`, `web/src/components/work/WorkFeature.astro`, `web/src/pages/work/[slug].astro`
- Create: `web/tests/e2e/transitions.spec.ts`

**Interfaces:**
- Consumes: home features and work pages (Tasks 3, 8).
- Produces: `view-transition-name: work-title-<slug>` on the feature title and the work page `h1`; `work-visual-<slug>` on the feature visual and the work page `.visual`'s `svg`.

- [ ] **Step 1: Write failing e2e** `transitions.spec.ts`:

```ts
test("a feature title and its page heading share a transition name", async ({ page }) => {
  await page.goto("/");
  const slug = await page.locator("#work h3 a").first().getAttribute("href").then((h) => h!.split("/").pop()!);
  expect(await page.locator("#work h3").first().evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe(`work-title-${slug}`);
  await page.goto(`/work/${slug}`);
  expect(await page.locator("h1").evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe(`work-title-${slug}`);
});
test("transition names are unique on every route", ...);   // all computed names except "none" have no duplicates
test("navigating to a case study runs a view transition", ...);   // addInitScript records pagereveal e.viewTransition !== null and, after .ready, document.getAnimations().length > 0
test("reduced motion keeps the swap but runs no animation", ...); // reducedMotion reduce: same record, getAnimations().length === 0
test("prose headings match the heading roles", ...);       // T1-2: on a work page, .prose h2 font-size, line-height, font-stretch equal a Section h2 on / at the same width
```

- [ ] **Step 2:** Run `cd web && E2E_PORT=4580 npx playwright test tests/e2e/transitions.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `global.css`: `@view-transition { navigation: auto; }`; `::view-transition-group(*) { animation-duration: 0.3s; }`; and under `prefers-reduced-motion: reduce`, `::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }`. The existing `*` rule does not reach these pseudo-elements. Names go in inline `style` from the slug. T1-2: fold `.prose h2` and `.prose h3` into selector lists with `.t-heading` and `.t-subhead`, including the breakpoint blocks.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/work.spec.ts tests/e2e/home.spec.ts tests/e2e/static.spec.ts` (same port). Expected: all pass.
- [ ] **Step 5:** Commit: `Morph case-study titles and visuals across pages`.

### Task 10: Quality gates for motion

**Files:**
- Modify: `web/tests/e2e/static.spec.ts`, `.github/workflows/ci.yml`
- Create: `web/tests/e2e/perf.spec.ts`

**Interfaces:**
- Consumes: everything above; helpers (Task 3); budget output (Task 2).
- Produces: phase 2 gates in CI on both sets.

- [ ] **Step 1: Write the failing gates.** Add to `static.spec.ts`, inside the existing describes:

```ts
// without JavaScript
test(`${r} keeps the hero name at 125% and draws no canvas`, ...);   // routes with h1.name; 0 canvas on every route
// reduced motion
test(`${r} starts no harness and loads no scene code`, ...);         // after 2.5 s: no data-motion, 0 .pin-spacer, 0 canvas, jsResources equal /about's
```

`perf.spec.ts`:

```ts
test("the hero name is the LCP element", async ({ page }) => {   // every width
  await page.goto("/");
  const tag = await page.evaluate(() => new Promise<string>((res) => new PerformanceObserver((l) => {
    const e = l.getEntries().at(-1) as any; res(e.element?.closest("h1") ? "h1" : e.element?.tagName ?? "none");
  }).observe({ type: "largest-contentful-paint", buffered: true })));
  expect(tag).toBe("h1");
});
for (const r of ["/", "/agents", ...workRoutes]) test(`${r} stays under 0.02 CLS with motion while scrolling`, ...);   // w1440 and w768: waitForMotion, scrollThrough, layoutShift < 0.02
test("first paint shows the still frames before GSAP arrives", ...);  // page.route delays every chunk but the entry scripts by 3 s; at DOMContentLoaded + 500 ms every [data-scene] is visible with data-frame final and no data-motion
```

- [ ] **Step 2:** Run `cd web && E2E_PORT=4590 npx playwright test tests/e2e/static.spec.ts tests/e2e/perf.spec.ts`. Expected: the new tests pass on the merged wave 2 branch. A failure is a scene defect: report it to the lead with the route, width and assertion, and fix only test plumbing here.
- [ ] **Step 3: CI.** Raise the `web` job's `timeout-minutes` to 45. The existing steps already run e2e, budget and lhci on both sets; add nothing else. Run `actionlint` if available; otherwise `npx --yes action-validator .github/workflows/ci.yml` or report that neither ran.
- [ ] **Step 4: Verify both sets**, from `web/`:
  - `CONTENT_SET=example npm run build && npm run budget && npm run lhci`: every route `initial` < 5 KB and `total` < 90 KB; all lhci assertions pass. Report `/`'s numbers and its mobile performance score.
  - `CONTENT_SET=real npm run build && npm run budget && npm run lhci`: same.
  - `CONTENT_SET=real E2E_PORT=4591 npx playwright test`: all pass.

  If lhci performance drops below 0.95 because the harness loads on mobile, stop and report the trace to the lead. Do not loosen an assertion.
- [ ] **Step 5:** Commit: `Gate motion on no-JS, reduced motion, LCP and CLS`.

### Task 11: Carry-forward cleanup

**Files:**
- Modify: `web/src/lib/format.ts`, `web/tests/unit/format.test.ts`, `web/src/lib/andon.ts`, `web/tests/unit/andon.test.ts`, `web/tests/e2e/andon.spec.ts`, `web/tests/unit/schemas.test.ts`, `web/src/pages/404.astro`

**Interfaces:**
- Consumes: phase 0 and phase 1 code as is.
- Produces: no new interfaces; behavior unchanged except the fixes below.

- [ ] **Step 1: Write failing tests.**

```ts
// format.test.ts
it("never repeats a slug when a name already ends in a suffix", () =>       // T3-4
  expect(new Set(uniqueSlugs(["a", "a", "a-2"])).size).toBe(3));
it("strips combining marks", () => expect(slugify("Café Señor")).toBe("cafe-senor"));   // T3-5 guard (regex becomes ̀-ͯ)
// andon.test.ts
it("turns red on a 200 whose body is not ok", ...);                         // P0 T4-1: getStatus resolves { status: "degraded" } -> "red"
it("does not poll on visibility right after an interval poll", ...);       // P0 T4-3: fake timers; interval poll at t, visibilitychange at t + 1 s -> 1 call
// schemas.test.ts
it("requires at least one practice", ...);                                  // T2-1
it("requires a guardrail", ...);
```

`andon.spec.ts`: "a slow API shows amber" (P0 T4-5): route `/api/status` delayed 1200 ms with an ok body; dot `data-andon="amber"`, text "API status: slow".

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/format.test.ts tests/unit/andon.test.ts tests/unit/schemas.test.ts`. Expected: FAIL on the dedupe and visibility tests (the others may already pass and stay as guards).
- [ ] **Step 3: Implement.** `uniqueSlugs` skips suffixes already taken by input names. Write the slugify range as `̀-ͯ`. `startPolling` records the last poll start and polls on visibility only when `intervalMs` has passed since then. 404 (T1-5): replace the Tailwind utilities with `grid-page`, `.col-text` and `.bleed-right`, keeping the same spacing tokens. The off-piste frame must not change.
- [ ] **Step 4:** Run the Step 2 command and `E2E_PORT=4600 npx playwright test tests/e2e/andon.spec.ts tests/e2e/notfound.spec.ts tests/e2e/static.spec.ts`. Expected: all pass. Note that 4600 is this task's only exception to the 4500 to 4599 range; any free port in that range also works.
- [ ] **Step 5:** Commit: `Clear phase 0 and phase 1 carry-forward minors`.

## Exit

On the merged branch, from a clean checkout after `npm ci` with Playwright browsers installed: `npm run check` 0 errors; `npm test` all pass; `npm run e2e` all pass at 375, 768 and 1440, including the motion, no-JS, reduced-motion, dark and transition passes; `CONTENT_SET=real` e2e all pass; for both sets, `npm run budget` shows every route `initial` under 5 KB and `total` under 90 KB, and `npm run lhci` passes. After a local e2e run, nothing listens on the run's `E2E_PORT`. The banned-terms grep is clean on files, added lines and commit messages. CI is green on `rewrite`. The lead views `/`, `/agents` and one work page at 1440 and 375 with motion on and with reduced motion, and checks the hero name for clipped descenders. Phase 3 gets its own plan.
