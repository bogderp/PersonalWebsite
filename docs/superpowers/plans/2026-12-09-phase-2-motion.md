# Phase 2: Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the toolchain first (Node 26, Python 3.15 or 3.14, current lhci and lockfiles), then put the signal line in motion on top of the phase 1 still frames: a shared scene harness with Lenis smooth scroll on desktop, the live hero signal on a WebGL2 scope shader (Canvas 2D fallback) with the name widening letter by letter, scenes 2 to 4 scrubbed by scroll (pinned from 768px) with one signal thread handed between them, pinned case-study visuals, split feature titles, and cross-document view transitions. Every still frame stays exactly what phase 1 ships, for JS-off and reduced-motion readers. Owner direction 2: go all out on motion now; performance gates only warn in phase 2, and the Phase 2b pass at the end of this plan makes them blocking again.

**Architecture:** A small boot module in `Base.astro` waits for idle, skips everything under reduced motion, and dynamically imports the harness plus one module per `[data-scene][data-animate]` on the page, plus the thread module on `/`. The harness owns GSAP, ScrollTrigger, `gsap.matchMedia` and, in desktop mode, Lenis (driven by `gsap.ticker`): each scene module only builds a paused timeline whose progress 1 is the still frame, and the harness attaches a ScrollTrigger from one pure `triggerConfig` table, so "no pinning under 768px" and reduced-motion reverts live in one place. Each scene module imports and registers only the plugins it uses, so plugins load in the lazy chunks of the routes that need them. The thread is an `aria-hidden` SVG overlay whose connectors run in the page margins from one scene's line to the next; it mounts after the scenes and reads their ScrollTriggers. View transitions are CSS only.

**Tech Stack:** Node 26, Python 3.15 (else 3.14), Astro 7, TypeScript (7 if `astro check` supports it, else 6), GSAP 3.15 (core, ScrollTrigger, SplitText, Flip, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin, ScrambleTextPlugin), Lenis 1.3, raw WebGL2 with a Canvas 2D fallback, CSS view transitions, Vitest, Playwright, axe, Lighthouse CI.

**Spec:** `docs/superpowers/specs/2026-12-09-site-rewrite-design.md` (Frontend, Tests, Delivery order phase 2). Scene intent: the owner's private brief, sections "The idea", "Design tokens" (type moves) and "Scenes (top to bottom)" 1 to 5 and "Mobile"; the lead gives its absolute path. Never copy employer or case-study specifics from it into code, tests, comments or content.

## Global Constraints

Task 1 replaces the phase 0 "Node 24, Python 3.12" floor with Node 26 and the Python version Task 1 lands; after it, every phase 0 and phase 1 constraint still binds (see `docs/superpowers/plans/2026-12-09-phase-1-static-site.md`, Global Constraints, and the ledger rulings R1 to R25). The ones workers trip on:

- The repo is public. No employer, customer or internal product names anywhere, including example content, tests, comments and commit messages.
- Before writing code against GSAP, Astro, Playwright or Lighthouse CI APIs, check current docs through Context7. Verified for this plan (2026-12-09): `gsap` 3.15.1 on npm, license "Standard 'no charge' license" (all plugins free, including SplitText); plugins import from subpaths (`gsap/ScrollTrigger`, `gsap/SplitText`, `gsap/Flip`, `gsap/DrawSVGPlugin`, `gsap/MorphSVGPlugin`, `gsap/MotionPathPlugin`, `gsap/ScrambleTextPlugin`) and need `gsap.registerPlugin`; MotionPath's `motionPath: { path, align, alignOrigin, start, end }` rides a target along a path element or path string; ScrambleText's `scrambleText: { text, chars, revealDelay, speed }` swaps an element's text through random characters; Lenis 1.3.30 on npm (`lenis`): `new Lenis({ autoRaf: false, anchors: true })`, `lenis.on("scroll", ScrollTrigger.update)`, `gsap.ticker.add((t) => lenis.raf(t * 1000))`, `gsap.ticker.lagSmoothing(0)`, `lenis.scrollTo(target, { immediate: true })`, `lenis.destroy()`; SplitText's default `aria: "auto"` puts an `aria-label` with the element's `textContent` on the split element and `aria-hidden` on every piece, and ignores the semantics of nested elements, so only split elements whose content is plain text; `mask` wraps each piece in a clipping wrapper; `autoSplit` only matters when splitting lines; `revert()` restores the original `innerHTML`; DrawSVG values name the drawn segment (`"0% 100%"` is fully drawn) and it writes `stroke-dasharray` and `stroke-dashoffset`; MorphSVG's `shape` takes an element, selector or raw path string and rewrites `d`; `Flip.getState` then `Flip.from(state, { scale: true })` returns a timeline that animates with transforms instead of `width`/`height`; `gsap.matchMedia().add(conditions, handler)` reverts everything created in the handler when its conditions stop matching; pinning wraps the pinned element in a `div.pin-spacer`; numeric `scrub` is catch-up seconds; Playwright `webServer.gracefulShutdown: { signal, timeout }` signals the process group.
- **Motion tools are open** (spec Frontend, owner direction 2). GSAP and any plugin, Lenis, WebGL, Three.js, canvas and shaders are allowed where they add something; the Motion Design tool table records which one each scene uses and why. Everything loads lazily after first paint. Still no client router (view transitions are CSS) and no second tweening library next to GSAP. Small interactions use CSS transitions.
- **Motion properties** (spec "Scene rules", relaxed twice). Any property, SVG attribute, canvas, WebGL or shader effect may animate where it makes the motion better; phase 2b tunes the cost. Task 3's `layoutWrites` report lists layout writes for phase 2b and never fails.
- **Every scene has a still final frame.** A scene timeline at progress 1 renders exactly the phase 1 markup's computed `opacity` and `transform`. Plugins that rewrite geometry (MorphSVG `d`, DrawSVG dashes) act only on `data-motion-only` clones or the thread overlay; the original element swaps in by opacity when their shapes match, so still-frame elements end with their phase 1 `d` and no dash styles. The only text a scene rewrites is an `aria-hidden` label, restored at progress 1 and on revert. Elements that exist only for motion carry `data-motion-only` or sit at `opacity: 0` in the still frame's CSS.
- **No pinning under 768px** (blocking). Phones get the scenes as a vertical sequence of still frames with inline scrubs. Work-page visuals pin only from 1024px (their two-column breakpoint). No phone pin is proposed in this plan; any later one needs a lead ruling first.
- **`prefers-reduced-motion: reduce`** (blocking) loads no motion code at all (no GSAP, no Lenis, no WebGL) and shows every still frame with the signal stopped. Switching it on mid-session reverts every scene, destroys Lenis and the WebGL context, and leaves the still frames.
- **JS off or failed** (blocking): every page works and shows its still frames.
- **Scenes load after first paint.** GSAP, Lenis, the WebGL signal and each scene are dynamic imports started on idle. The prerendered still frame (the hero name) is the LCP element. This is the architecture, not a gate.
- **Budgets warn in phase 2** (owner direction 2). One env flag, `PERF_GATES` (`warn` by default in phase 2, `error` after Phase 2b), sets the level of: each route's total JS at most 90 KB gzip, lazy chunks included; initial JS (HTML entry scripts plus their static imports and inline scripts) at most 5 KB gzip; Lighthouse mobile performance at least 0.95; CLS at most 0.02; LCP at most 1500 ms. At `warn`, `npm run budget` and `npm run lhci` print the numbers and exit 0. Always blocking: axe, Lighthouse accessibility and best-practices at least 0.95, no render-blocking JS, and the still-frame, reduced-motion and JS-off tests. `LAZY_EXCLUDE` stays empty; it is reserved for phase 3.
- **No client framework.** Scenes are plain TypeScript modules. React is reserved by the spec for the phase 3 ask box and terminal islands; phase 2 adds no React (a review item now that the deps test is gone).
- **Text stays readable.** Copy never dims. Only `aria-hidden` decoration animates, plus two split texts: the hero name and the home feature title links. SplitText's `aria: "auto"` gives each split element its full text as its accessible name and hides the pieces, so readers get one string and axe stays clean. Split pieces move only by `transform` or `wdth`, never `opacity`. The career band links take transforms only, as before. ScrambleText runs only on the `aria-hidden` career labels; readers get the band's visually hidden text.
- Comments explain why, never what. Doc comment at most 4 lines, inline at most 2, file header at most 6.
- Workers run e2e with their own `E2E_PORT` from 4500 to 4599 (each task's steps name one; Task 1 uses 4500), never 4321. Worktrees without another wave's content build against `CONTENT_DIR=tests/fixtures/content`; the lead re-runs both real builds after each merge.
- Commit locally after each task: subject plus one tight paragraph. Never push, never merge.

## Review Focus

1. A reader deep-links or reloads mid-page on desktop (`/#experience`, `/#work`): pin spacers inserted above the viewport must not strand them; the anchored heading stays in the viewport after the harness and Lenis start. (Task 3)
2. A keyboard user tabs into an animated scene before scrolling to it (a career band link or a feature title link at progress 0): the focused link is visible at its still-frame size within one second. (Task 3 harness rule, Task 6 and Task 9 tests)
3. Reduced motion switched on mid-session: pins, canvas, the thread overlay and inline styles are gone, split text is reverted (no `.char` or `.word` pieces, no added `aria-label`), every scene matches its no-JS frame, the name is at 125%. (Tasks 3, 4, 9, 12)
4. A short desktop viewport (1280 by 600) where a scene section is taller than the viewport less 96px: that section scrubs inline instead of pinning, nothing is clipped, nothing overflows. (Task 3)
5. The GSAP chunk fails to load (offline after first paint): `html[data-motion="off"]`, every still frame visible, the hero name at 125% and unsplit, no thread overlay, no console error beyond the failed request. (Tasks 3, 4)
6. The thread meets each scene's line: after a resize within a mode and after crossing 768, every connector end sits on its anchor within 2px; no connector shows while a section is pinned or once the reader has scrolled past. (Task 12)
7. Split text reads as one string: with motion on, the hero `h1` and each feature title link expose the full text as their accessible name, the pieces are `aria-hidden`, and axe stays clean at three scroll points. (Tasks 4, 9)
8. Lenis on desktop: a deep link, the harness focus rule, keyboard scrolling (Space, Page Down, End) and find-in-page all land on their target; Lenis never starts on phones, touch-only devices or under reduced motion. (Task 3)
9. WebGL2 is missing or its context is lost mid-session: the hero falls back to the Canvas 2D line in place, with no blank frame and no console error. (Task 4)

---

## Motion Design

The signal line carries the page. Each scene's timeline runs from a start state to the phase 1 still frame; scroll scrubs it with 0.6 s catch-up, on top of Lenis smoothing on desktop. Between scenes on `/`, a thread hands the line on: a connector draws down the page margin to the next scene's line and retracts into it. The only text that moves is the hero name and the home feature titles, split by SplitText into `aria-hidden` pieces.

| Scene | Root | ≥ 768 | < 768 | Timeline (0 → 1) |
| --- | --- | --- | --- | --- |
| 1 Hero signal | `[data-scene=signal]` on `/` | live WebGL2 scope trace (Canvas 2D fallback), not pinned | same | the trace keeps a phosphor afterglow that decays each frame; the name, split into characters, widens `--name-stretch` 75 → 125 one character after another from the left (each 0.5 long, starts spread over 0 to 0.5); canvas amplitude 1 → 0.35; scrubbed from scroll 0 until the signal figure's bottom leaves the top |
| 2 Signal to state | `[data-scene=state]` | section pinned for 150% of the viewport | inline scrub | a motion-only noise path (the hero's seed, ends tapered to the midline) morphs into the step path (MorphSVG) over 0 to 0.5; at 0.5 it hands over to the original step path by an opacity swap; strip segments grow `scaleX` 0 → 1 from the left in order over 0.5 to 0.9 |
| 3 State to career | `[data-scene=career]` on `/` | section pinned for 150% | inline scrub | bands (wide) or fills (narrow) start as equal, touching segments in chronological order (the state strip read as roles) and Flip to their dates over 0 to 0.6, staggered; each label scrambles from a machine-state code (`RUN`, `IDLE`, `DOWN`) into its company name as its band lands (ScrambleText); promotion ticks grow `scaleY` 0 → 1; year axis fades in over 0.9 to 1 |
| 4 Agents | `[data-scene=agents]` on `/` and `/agents` | section pinned for 300% | inline scrub | six equal stages; a clone of the trunk draws from the left across all six (DrawSVG); clones of the branch paths draw from the orchestrator to the merge over stages 2 to 5; one motion-only token per branch rides its branch from the orchestrator to the merge over stages 2 to 5 (MotionPath, aligned to the branch); at stage k the graph circles with `data-stage=k` go `opacity` 0 → 1 and `scale` 0.4 → 1; a decorative indicator beside stage k fades in, then out when k + 1 starts (the last fades out at 1); at 6 the clones hand over to the original strokes; stage text never dims |
| 5 Work visual | `[data-scene=work]` on `/work/*` | from 1024 the visual pins beside the body until the body's bottom | inline scrub on the visual | at step k, clones of the stroked shapes in `[data-step=k]` draw in (DrawSVG), then the group fades in and the clones hand over; `[data-step-out=k]` fade out at step k |
| 6 Feature titles | `[data-scene=title]`, each home feature `h3` | inline scrub | same | the title link, split into words with a word mask, raises each word `yPercent` 100 → 0, in order |
| Thread | `svg.thread` overlay on `/` | not pinned | same | three connectors: hero → state on the right rail, state → career and career → agents on the left rail; each draws its head down to the next scene's line as that line reaches the viewport middle, with a 6px dot riding the head (MotionPath), then retracts its tail into it; hidden before any pin starts and once scrolled past |

Hero intro: when the harness starts with the hero in view, the canvas line draws in from the left over 1.2 s (`power2.out`), then streams live: new samples enter at the right at 30 samples per second. The canvas pauses when off screen or the tab is hidden. Not animated in phase 2: the `/about` career scene, home `WorkFeature` visuals, the work page `h1` (in view at load; the view transition morphs it) and the 404 frame. Flip runs only on in-page state changes; feature-to-page stays the CSS view transition, since Flip cannot carry state across a document load.

Tools, per scene (owner direction 2: use what adds something; Phase 2b weighs the cost):

| Tool | Where | Why |
| --- | --- | --- |
| Lenis | harness, desktop mode only | smooths wheel input so pinned scrubs glide; off on phones and touch, as the brief asks |
| WebGL2, raw (about 3 KB of own code) | hero signal | a scope's phosphor persistence (render to texture, decay, redraw) makes the line read as a live instrument; the feedback loop runs on the GPU instead of repainting history on the main thread |
| Canvas 2D | hero fallback | no WebGL2, a lost context, or Phase 2b's low tier |
| SplitText | hero name, feature titles | per-character `wdth` wave; word reveals with one accessible string |
| MorphSVG | scene 2 | noise becomes steps: the brief's "scrubs the noise flat" |
| Flip | scene 3 | the strip re-labels into roles as a real layout change |
| ScrambleText | scene 3 labels | the state codes decode into names: signal → state → story |
| DrawSVG | scene 4 strokes, work visuals, thread | strokes draw like a plotter |
| MotionPath | scene 4 tokens, thread head dot | something travels the branch and the thread, so the eye follows the line |
| Not used: Three.js | | every scene is a 2D line or graph; it would add about 150 KB for nothing a shader alone can't do |
| Not used: Observer, Draggable, Inertia, CustomEase | | no gesture or custom-ease need in these scenes |

Thread geometry (Task 12). Rails: the right rail sits at `clientWidth − gutter / 2`; the left rail halfway between the viewport's left edge and the scene figures' left edge. Anchors are box edges, never animated paths:

| Connector | From | To |
| --- | --- | --- |
| hero → state | hero `svg.trace`, vertical middle, at the right rail | state `svg.trace`, vertical middle, at the right rail (a straight vertical line) |
| state → career | state `.strip`, left end, vertical middle | career `.wide .strip` (≥ 1024) or the first `.narrow .track`, left end, vertical middle |
| career → agents | the career anchor above | the shown `svg.graph`: left edge and vertical middle of `.h`, or top centre of `.v` |

In a pinned section, an anchor a connector leaves from is placed where the pin releases (`st.end` plus the anchor's offset in the pin target), and an anchor a connector arrives at where the pin starts (`st.start` plus the offset).

Trigger table (the only source of pin rules; Task 3 implements it as `triggerConfig`; the thread takes its ranges from `connectorRange`, Task 12, and never pins):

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
  src/scenes/types.ts        SceneName, Mode, TriggerKind, SceneContext, Motion, SceneModule, MountedScene, ThreadModule
  src/scenes/triggers.ts     MEDIA, SCRUB, triggerConfig (pure)
  src/scenes/boot.ts         scenesToLoad, needsThread, whenIdle, boot (entry, imported by Base)
  src/scenes/harness.ts      startHarness: GSAP, matchMedia, ScrollTrigger, html[data-motion]
  src/scenes/smooth.ts       startSmooth: Lenis on the GSAP ticker (desktop only)
  src/scenes/signal-gl.ts    WebGL2 scope renderer for the hero; signal.ts falls back to Canvas 2D
  src/scenes/{signal,state,career,agents,work,title}.ts   one SceneModule each
  src/scenes/thread.ts       ThreadModule: the svg.thread overlay
  src/lib/thread.ts          connectorPath, connectorRange (pure)
  scripts/e2e-server.mjs     Playwright webServer wrapper that dies with the runner
  tests/e2e/helpers/motion.ts   shared e2e helpers
  tests/e2e/{motion,scene-hero,scene-state,scene-career,scene-agents,scene-work,scene-thread,scene-title,transitions,perf}.spec.ts
  tests/unit/{triggers,boot,e2e-server,scene-state,scene-career,scene-agents,thread}.test.ts
  lighthouserc.cjs           perf, CLS and LCP levels follow PERF_GATES (Task 2)
content/example/work/line-status-board.md   new, not featured, visual machine-state
```

## Order

Each wave runs in parallel worktrees with the file claims listed per task; claims inside a wave are disjoint. No task edits `tests/unit/scenes.test.ts`: phase 1 still-frame assertions must keep passing untouched.

- Wave 0: Task 1 alone (toolchain upgrade; every later task builds on it).
- Wave 1: Tasks 2, 3.
- Wave 2: Tasks 4, 5, 6, 7, 8, 12. Task 12 (the thread) is numbered last so Tasks 9 to 11 keep their numbers; it anchors on phase 1 selectors that the DOM contract freezes, so it does not wait for its wave siblings.
- Wave 3: Tasks 9, 10, 11.

Carried forward (binding): the phase 1 final review's "defer to phase 2" items are folded as follows. Orphaned `astro preview`, T11-1, T11-3: Task 2. T3-1: Task 4. T4-6: Task 5. T3-3, T4-1: Task 6. T7-1, T2-2: Task 8. T1-2: Task 9 (it owns `global.css` in wave 3). T4-5 (thin scene coverage): each scene task's unit file. T1-5, T2-1, T3-4, T3-5, phase 0 T4-1, T4-3, T4-5: Task 11. T8-4 is closed by the phase 1 final fix (band slugs drive about ids, band-link e2e).

## Shared Interfaces

```ts
// src/scenes/types.ts (Task 3)
import type { gsap } from "gsap";
export type SceneName = "signal" | "state" | "career" | "agents" | "work" | "title";
export type Mode = "desktop" | "mobile";
export type TriggerKind = "hero" | "pinned" | "inline" | "aside";
export interface SceneContext { gsap: typeof gsap; mode: Mode; wide: boolean; scrollTo(y: number): void }   // through Lenis when it runs
export interface Motion {
  timeline: gsap.core.Timeline;  // paused; progress 1 renders the still frame
  kind: TriggerKind;
  trigger?: Element;             // default: the scene root
  pinTarget?: Element;           // default: root.closest("section") ?? root
  length?: number;               // pinned scroll length in viewport heights, default 1.5
  cleanup?: () => void;          // non-GSAP resources (ticker listeners, observers, canvas)
}
export interface SceneModule { mount(root: HTMLElement, ctx: SceneContext): Motion }
export interface MountedScene { name: SceneName; root: HTMLElement; st: ScrollTrigger; pinned: boolean; pinTarget: Element }
export interface ThreadModule { mount(scenes: MountedScene[], ctx: SceneContext): { cleanup(): void } }
// types.ts also has: import type { ScrollTrigger } from "gsap/ScrollTrigger";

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
export function needsThread(names: SceneName[]): boolean;   // "signal" plus at least one of state, career, agents
export function whenIdle(win: { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown;
  setTimeout: (cb: () => void, ms: number) => unknown }, fn: () => void): void;
export function boot(): void;   // browser entry

// src/scenes/smooth.ts (Task 3)
export function startSmooth(g: typeof gsap, st: typeof ScrollTrigger): { scrollTo(y: number): void; destroy(): void };

// src/scenes/harness.ts (Task 3)
export function startHarness(roots: HTMLElement[], modules: Partial<Record<SceneName, SceneModule>>, thread?: ThreadModule): void;

// Each scene file exports: export const scene: SceneModule. src/scenes/thread.ts exports: export const thread: ThreadModule
// Each scene module imports and registers its own plugins: signal and title SplitText, state MorphSVGPlugin,
// career Flip and ScrambleTextPlugin, agents and thread DrawSVGPlugin and MotionPathPlugin, work DrawSVGPlugin.
// The harness registers ScrollTrigger.
```

DOM contract:

- `html[data-motion="desktop" | "mobile"]` while the harness runs; removed on revert; `"off"` when boot fails to load the harness or a scene. CSS keys motion-only start states on it.
- Scene roots keep phase 1's `data-scene` and `data-frame="final"`; animated placements add `data-animate`. Components take `animate?: boolean` (default false). The work page's `.visual` wrapper becomes a scene root: `data-scene="work" data-frame="final" data-animate`.
- `data-motion-only` marks JS-created or motion-only nodes (the hero canvas, the state noise path, the agents stroke clones, tokens and stage indicators, the work stroke clones). The hero canvas carries `data-renderer="webgl2" | "2d"`. `html.lenis` is present while Lenis runs. The thread overlay is `svg.thread[data-motion-only][aria-hidden="true"]`, appended to `body`, with one `path.connector` per connector.
- `data-stage="1".."6"` on agent graph elements and stage `li`s; `data-step`, `data-step-out` on work visual groups.
- Split text: `h1.name` pieces are `span.char`; feature title pieces are `span.word` inside word masks. The home `WorkFeature` `h3` is a scene root: `data-scene="title" data-frame="final" data-animate` (Task 9).
- Thread anchors, frozen for wave 2 (Tasks 4 to 8 keep these selectors and boxes): `[data-scene=signal] svg.trace`; `[data-scene=state] svg.trace` and `.strip`; `[data-scene=career] .wide .strip` and `.narrow .track`; `[data-scene=agents] svg.graph.h` and `svg.graph.v`.

Library additions (pure):

```ts
// lib/signal.ts (Task 4)
signalStream(seed: number, o?: { amplitude?: number }): () => number   // endless; same mix as signalSamples, periods 320/9 and 320/23 samples
// lib/timeline.ts (Task 6)
promoOffset(promoFrac: number, band: { startFrac: number; endFrac: number }): number   // percent 0..100 within the band; 0 for a zero-width band
// lib/graph.ts (Task 7)
stageOf(p: Pt, marks: { n: number; x: number; y: number }[], orientation: "horizontal" | "vertical"): number   // last mark at or before p on the main axis, min 1
// lib/thread.ts (Task 12)
connectorPath(from: Pt, to: Pt, railX: number, r?: number): string   // horizontal to the rail, vertical, horizontal to `to`; corners rounded at r (default 8, at most half the shorter leg); "M x,y V y2" when from.x = to.x = railX
connectorRange(o: { fromY: number; toY: number; vh: number; after: number; before: number }): { start: number; turn: number; end: number }   // scroll px; see Task 12
```

Shared e2e helpers (`tests/e2e/helpers/motion.ts`, Task 3):

```ts
waitForMotion(page: Page, mode: "desktop" | "mobile"): Promise<void>          // html[data-motion] equals mode, 10 s timeout
jsResources(page: Page): Promise<string[]>                                    // sorted pathnames of loaded .js resources
scrollThrough(page: Page): Promise<void>                                      // 300px wheel steps to the bottom, then 1 s settle
frameSnapshot(root: Locator): Promise<{ opacity: string; transform: string }[]>  // root and descendants minus canvas and [data-motion-only]; identity matrices and transform attributes normalize to "none"
layoutWrites(page: Page, run: () => Promise<void>): Promise<{ layout: string[]; d: number; seen: number }>  // report only, never asserted in phase 2; observes style and d attribute changes under [data-animate] roots, skipping canvas, [data-motion-only] and their descendants, while `run` runs; `layout` lists changed layout property names, `d` counts d changes, `seen` counts every style change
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
- Modify: `web/playwright.config.ts`, `web/scripts/budget-lib.mjs`, `web/scripts/check-budget.mjs`, `web/tests/unit/budget.test.ts`, `web/lighthouserc.cjs`
- Create: `web/tests/unit/lighthouserc.test.ts`

**Interfaces:**
- Consumes: phase 1 `budget-lib.mjs` (`scriptsInHtml`, `reachableChunks`, `htmlRoutes`, `LAZY_EXCLUDE`).
- Produces: `staticChunks(entries: string[], read: (p: string) => string | undefined): string[]` (static `import … from "x"` and `import "x"` only); `parseBudget(value: string | undefined, fallback: number): number` (throws `BUDGET_KB must be a positive number, got "<value>"` on non-finite or ≤ 0); `scriptsInHtml` accepts single- or double-quoted attributes; `perfLevel(value: string | undefined): "warn" | "error"` (unset gives `"warn"` in phase 2; anything but `warn` or `error` throws `PERF_GATES must be warn or error, got "<value>"`); `check-budget.mjs` prints `/  initial 2.1 KB, total 61.3 KB gzip` per route, names routes over `BUDGET_KB` (default 90) total or `INITIAL_KB` (default 5) initial, and exits 1 for them only when `perfLevel(process.env.PERF_GATES)` is `"error"` (at `warn` it prints `warn:` lines and exits 0). `lighthouserc.cjs` sets performance, CLS and LCP to that level and keeps accessibility and best-practices at `error`. Playwright's webServer never outlives the runner.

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
it("warns by default in phase 2", () => expect(perfLevel(undefined)).toBe("warn"));
it.each(["warn", "error"] as const)("accepts PERF_GATES=%s", (v) => expect(perfLevel(v)).toBe(v));
it("rejects an unknown PERF_GATES", () => expect(() => perfLevel("off")).toThrow(/warn or error/));
```

In `lighthouserc.test.ts` (require the config with `PERF_GATES` set per case, after clearing the require cache):

```ts
it.each(["warn", "error"])("puts performance, CLS and LCP at %s", (level) => {
  const a = load(level).ci.assert.assertions;
  for (const k of ["categories:performance", "cumulative-layout-shift", "largest-contentful-paint"]) expect(a[k][0]).toBe(level);
});
it.each(["warn", "error"])("keeps accessibility and best-practices blocking at %s", (level) => {
  const a = load(level).ci.assert.assertions;
  expect([a["categories:accessibility"][0], a["categories:best-practices"][0]]).toEqual(["error", "error"]);
});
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

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/budget.test.ts tests/unit/e2e-server.test.ts tests/unit/lighthouserc.test.ts`. Expected: FAIL (`staticChunks` and `perfLevel` not exported; wrapper missing; levels hard-coded).
- [ ] **Step 3: Implement** `staticChunks`, `parseBudget`, `perfLevel` and the quote fix in `budget-lib.mjs`; the initial and total lines and the warn or error exit in `check-budget.mjs` (initial = inline scripts plus `staticChunks` of the HTML's entries). In `lighthouserc.cjs`, read `perfLevel(process.env.PERF_GATES)` once and use it for the three performance assertions; the thresholds do not change. The default lives in `perfLevel` alone, so Phase 2b flips one line. `e2e-server.mjs`: spawn the command after `--` with inherited stdio except stdout's first line; poll `process.kill(watchPid, 0)` every 500 ms; on ESRCH, SIGTERM, SIGINT or SIGHUP, send SIGTERM to the child, SIGKILL after 3 s, then exit.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Prove the orphan, red first.** On the unchanged config: start `E2E_PORT=4510 npx playwright test tests/e2e/layout.spec.ts --project=w375` in the background, wait until `lsof -nP -iTCP:4510 -sTCP:LISTEN` shows a listener, `kill -9` the Playwright runner pid, wait 5 s, run the `lsof` again. Expected: a listener is still there (the orphan). Kill it.
- [ ] **Step 6: `playwright.config.ts`.** `webServer.command`: `` `npm run build && node scripts/e2e-server.mjs --watch-pid $PPID -- node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port ${port}` `` (in `sh -c`, `$PPID` is the Playwright runner), `env` adds `ASTRO_TELEMETRY_DISABLED: "1"`, `gracefulShutdown: { signal: "SIGTERM", timeout: 5000 }`. Leave the `preview` npm script alone.
- [ ] **Step 7:** Repeat Step 5 with the new config. Expected: no listener after 5 s. Then run `E2E_PORT=4510 npx playwright test tests/e2e/layout.spec.ts` to completion and `lsof` again. Expected: all pass; no listener.
- [ ] **Step 8:** Run `cd web && npm run check && npm test && CONTENT_SET=example npm run build && npm run budget && BUDGET_KB=abc npm run budget; echo "exit $?"`. Expected: 0 errors; all pass; every route listed with `initial` about 1.1 KB and `total` about 1.1 KB; the last run prints the positive-number error and `exit 1`. Then `BUDGET_KB=0.5 npm run budget; echo "exit $?"` prints `warn:` lines and `exit 0`, and `PERF_GATES=error BUDGET_KB=0.5 npm run budget; echo "exit $?"` prints `exit 1`.
- [ ] **Step 9:** Commit: `Kill the e2e preview with its runner; budget initial JS; perf gates warn`.

### Task 3: Scene harness

**Files:**
- Create: `web/src/scenes/types.ts`, `triggers.ts`, `boot.ts`, `harness.ts`, `smooth.ts`, and stubs `signal.ts`, `state.ts`, `career.ts`, `agents.ts`, `work.ts`, `title.ts`, `thread.ts`; `web/tests/unit/triggers.test.ts`, `boot.test.ts`; `web/tests/e2e/helpers/motion.ts`, `web/tests/e2e/motion.spec.ts`
- Modify: `web/package.json`, `web/package-lock.json` (dependencies `gsap` `^3.15.1` and `lenis` `^1.3.30`), `web/src/layouts/Base.astro` (one `<script>`), `web/src/components/scenes/SignalScene.astro`, `StateScene.astro`, `CareerScene.astro`, `AgentGraph.astro` (`animate` prop only), `web/src/pages/index.astro`, `web/src/pages/agents.astro` (pass `animate`), `web/src/pages/work/[slug].astro` (scene attributes on `.visual`; sticky only without motion), `web/tests/e2e/static.spec.ts` (the script-set test only)

**Interfaces:**
- Consumes: phase 1 scene roots and pages; Task 2's `E2E_PORT` plumbing.
- Produces: everything in Shared Interfaces under `src/scenes/` and the e2e helpers; stub scenes with the kinds later tasks keep: signal `hero`, state `pinned`, career `pinned`, agents `pinned` with `length: 3`, work `aside` with `trigger` = the sibling `.body`, title `inline`. Each stub returns an empty paused timeline. Each stub, and the `thread` stub (a `mount` that returns a no-op `cleanup`), already imports and registers the plugins its task will use (Shared Interfaces), so Step 8 measures the final dependency weight.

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
it("loads the thread only with the hero and a later line scene", () => {
  expect(needsThread(["signal", "state", "career", "agents", "title"])).toBe(true);
  expect(needsThread(["agents"])).toBe(false);            // /agents
  expect(needsThread(["signal", "title"])).toBe(false);
  expect(needsThread(["work"])).toBe(false);
});
```

`smooth.test.ts` is not needed: `startSmooth` is a thin adapter over Lenis, covered by the e2e below. The phase 2 deps test (allowlist, rAF and `.animate` bans) is dropped by owner direction 2.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/triggers.test.ts tests/unit/boot.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `types.ts`, `triggers.ts` (the trigger table in Motion Design), `boot.ts`, `harness.ts`, `smooth.ts`, the six scene stubs and the thread stub, and `npm i gsap@^3.15.1 lenis@^1.3.30`. The plugins ship inside `gsap`.
  - `boot()`: `whenIdle(window, …)` with `requestIdleCallback` timeout 2000. If `matchMedia("(prefers-reduced-motion: reduce)")` matches, add a one-shot `change` listener that boots when it stops matching, and return. Otherwise collect `document.querySelectorAll("[data-scene][data-animate]")`, `scenesToLoad`, and `Promise.all` of `import("./harness")`, each scene loader (`() => import("./state").then((m) => m.scene)`) and, when `needsThread`, `import("./thread").then((m) => m.thread)`. On rejection set `html[data-motion="off"]` and stop.
  - Stubs: `gsap.registerPlugin(...)` inside `mount`, with the plugin imported at the top of the stub, so each plugin lands in the chunk of the scene that uses it.
  - `startSmooth` (desktop mode only, and only when `matchMedia("(pointer: fine)")` matches, so touch keeps native scrolling): `new Lenis({ autoRaf: false, anchors: true })`, `lenis.on("scroll", st.update)`, a `gsap.ticker` listener calling `lenis.raf(time * 1000)`, `gsap.ticker.lagSmoothing(0)`. `scrollTo(y)` is `lenis.scrollTo(y, { immediate: true })`; `destroy` removes the listener, restores lag smoothing (`gsap.ticker.lagSmoothing(500, 33)`) and calls `lenis.destroy()`. The harness passes a native `scrollTo` in `SceneContext` when Lenis is off. Check the current Lenis docs through Context7 before writing it.
  - `startHarness`: register ScrollTrigger; wait for `document.fonts.ready` (so scenes that split text measure final glyphs and can split synchronously in `mount`); then `gsap.matchMedia().add(MEDIA, (ctx) => …)`. Return early unless `desktop` or `mobile` matched (the `wide` query alone can fire the handler). Set `html[data-motion]`, mount every root, compute `triggerConfig` from the pin target's `offsetHeight` and `innerHeight`, `ScrollTrigger.create({ animation: motion.timeline, trigger, pin: cfg.pin ? pinTarget : false, … })`. Collect a `MountedScene` per root. Then, if a thread module was passed, `thread.mount(mounted, ctx)` inside the same handler, after every scene's ScrollTrigger exists, and keep its `cleanup`. Then `ScrollTrigger.refresh()` and, if `location.hash` names an element, `ctx.scrollTo` to its top less the header height. Start Lenis in the desktop branch before mounting scenes and destroy it in the cleanup. Add a `focusin` listener per root: when focus lands inside a scene whose trigger is not past its end, `ctx.scrollTo(st.end)` so the focused content shows at its still frame. The cleanup returned to matchMedia runs each `motion.cleanup` and removes `data-motion` and the listeners.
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
test("switching reduced motion on mid-session reverts every scene", ...);   // emulateMedia({ reducedMotion: "reduce" }) -> no data-motion, 0 .pin-spacer, 0 svg.thread, 0 .char, 0 .word, frameSnapshot equals the JS-off snapshot per scene (the thread and split pieces arrive in wave 2 and 3; the counts hold from now on)
test("crossing 768 rebuilds without stale pins", ...);                       // 1440 -> 767: 0 .pin-spacer, mode mobile; -> 1024: 3 spacers, no horizontal overflow
test("a deep link keeps its target in view", ...);                          // w1440 goto /#experience; after waitForMotion, #experience bounding top within [0, innerHeight)
test("a short viewport scrubs tall sections inline", ...);                   // 1280x600: no .pin-spacer wraps a section taller than 504px; no overflow
test("a failed harness load leaves the still frames", ...);                  // page.route("**/harness*.js", r => r.abort()): data-motion "off"; every [data-scene] visible with data-frame final
test("scrolled-past scenes rest on their still frames", ...);               // for every [data-animate] except signal: scrollThrough, frameSnapshot equals the snapshot from a javaScriptEnabled:false context
test("report layout writes while scrolling", ...);   // report only, never fails: for /, /agents and one work page at the project width,
// layoutWrites around scrollThrough; attach { route, layout, d, seen } to test.info() and append it to test-results/layout-writes.json for Phase 2b
test("Lenis runs only on desktop with a fine pointer", ...);   // w1440: html has class "lenis"; w375 and w1440 with hasTouch and isMobile: no "lenis" class; reduced motion: none
test("keyboard scrolling and the focus rule work with Lenis", ...);   // w1440: End reaches the footer; Space scrolls down; focusing a career band link brings it into view within 1 s
test("nothing moves once scrolling stops", ...);                            // after scrollThrough, two frameSnapshots of every [data-animate] except signal 500 ms apart are equal
```

Update the static.spec script-set test so every Base route loads the same entry scripts as `/` (at most 2) and `/print/resume` loads none.

- [ ] **Step 7:** Run `cd web && E2E_PORT=4520 npx playwright test tests/e2e/motion.spec.ts tests/e2e/static.spec.ts tests/e2e/home.spec.ts tests/e2e/work.spec.ts && npm run check && npm test`. Expected: all pass; 0 errors; `scenes.test.ts` untouched and passing.
- [ ] **Step 8:** Run `npm run build && npm run budget`. Report only (`PERF_GATES` is `warn`): record every route's `initial` and `total`. `initial` should stay under 5 KB everywhere, since nothing motion-related is static. Because the stubs already register their plugins and Lenis, `/` should land near its final weight: about 97 KB (gzip of the minified builds, measured 2026-12-09: core 28.5, ScrollTrigger 18.0, Flip 9.7, MotionPath 9.7, MorphSVG 9.6, Lenis 6.3, ScrambleText 4.0, SplitText 3.7, DrawSVG 2.2, plus boot, harness and stubs). `/agents` about 68 KB, work pages about 56 KB, `/about` about 1 KB (it has no animated scene). Over 90 KB on `/` is expected and only warns; Phase 2b owns it. Report every route's numbers so Phase 2b has a baseline.
- [ ] **Step 9:** Commit: `Add the lazy scene harness on GSAP, ScrollTrigger and Lenis`.

### Task 4: Hero signal canvas and the widening name

**Files:**
- Modify: `web/src/scenes/signal.ts` (replace stub), `web/src/lib/signal.ts`, `web/src/components/scenes/SignalScene.astro`, `web/src/pages/index.astro` (hero name CSS and one `noscript`), `web/tests/unit/signal.test.ts`, `web/tests/e2e/home.spec.ts` (name test only)
- Create: `web/src/scenes/signal-gl.ts`, `web/tests/e2e/scene-hero.spec.ts`

**Interfaces:**
- Consumes: Task 3 `SceneModule`, `Motion` (`kind: "hero"`), helpers; phase 1 `signalSamples`, R19 sparse path.
- Produces: `signalStream`; the live canvas (`canvas[data-motion-only][data-renderer]` inside `.trace-box`), WebGL2 with phosphor persistence, Canvas 2D as the fallback; the hero name split into `span.char` pieces, each driven by its own `--name-stretch`, at every width. `svg.trace` keeps its box (the thread anchors on it).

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
test("the name starts condensed and widens letter by letter past the hero", async ({ page }, info) => {   // every width
  await page.goto("/"); await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
  const chars = page.locator("h1.name .char");
  const stretch = (i: number) => chars.nth(i).evaluate((e) => getComputedStyle(e).fontStretch);
  expect(await chars.count()).toBeGreaterThan(4);
  expect(await stretch(0)).toBe("75%");
  const st = await page.locator('[data-scene="signal"]').evaluate((e) => e.getBoundingClientRect().bottom + scrollY);
  await page.evaluate((y) => scrollTo(0, y * 0.3), st); await page.waitForTimeout(1000);
  expect(parseFloat(await stretch(0))).toBeGreaterThan(parseFloat(await stretch(-1)));   // the wave runs from the left
  await page.mouse.wheel(0, 1600); await page.waitForTimeout(1000);
  expect([await stretch(0), await stretch(-1)]).toEqual(["125%", "125%"]);
});
test("the split name reads as one string", ...);           // motion on, every width: getByRole("heading", { level: 1 }) has accessible name site.name; every .char has aria-hidden or an aria-hidden ancestor; AxeBuilder on .hero has no violations
test("splitting keeps the name's still-frame size", ...);  // motion on, after scrolling past: each h1.name > span box within 2% of the JS-off box (width and height)
test("reduced motion, no JS and a failed load show the name at 125% unsplit", ...);  // w375 and w1440: reduce; JS off; harness route aborted. 0 .char, h1 fontStretch "125%"
test("widening the name shifts no layout", ...);              // w1440 and w375: layoutShift after wheel through the hero < 0.001
test("the name box contains layout and paint", ...);          // getComputedStyle(h1.name).contain includes "layout" and "paint"
test("the canvas draws in the scheme's foreground", ...);     // emulate dark; the brightest pixel on the middle row is within 8 of rgb(236,238,236); both renderers
test("the hero uses WebGL2 and leaves an afterglow", ...);    // Playwright Chromium (SwiftShader): data-renderer "webgl2"; fake visibilityState "hidden" and dispatch visibilitychange so the stream stops on its last frame; that frame has non-transparent pixels off the brightest line in their column that are fainter than it
test("without WebGL2 the hero draws on Canvas 2D", ...);      // addInitScript makes getContext("webgl2") return null: data-renderer "2d"; two toDataURL 300 ms apart differ
test("a lost context falls back in place", ...);              // getExtension("WEBGL_lose_context").loseContext(): within 500 ms data-renderer "2d" on a canvas with the same box, frames still change, no console error
```

- [ ] **Step 6:** Run `cd web && E2E_PORT=4530 npx playwright test tests/e2e/scene-hero.spec.ts`. Expected: FAIL (no canvas; name 125% at the top).
- [ ] **Step 7: Implement.**
  - `SignalScene.astro`: wrap `svg.trace` in `<div class="trace-box">` (`position: relative`, same heights as the trace) so the canvas overlays it with `position: absolute; inset: 0`. The phase 1 scene tests must still pass.
  - `index.astro`: `.name, .name .char { font-stretch: calc(var(--name-stretch, 125) * 1%); }` and `.name { contain: layout paint; }`; the `.char` rule is needed because a child inherits the parent's computed `font-stretch`, not its formula. Paint containment clips descenders at line-height 0.92, so pad the block and cancel it with equal negative margins, then check "Bogdan" at 132px (and at the phone size) by screenshot. `@media (prefers-reduced-motion: no-preference) { :root:not([data-motion="off"]) .name { --name-stretch: 75; } }`, at every width (owner ruling: phones widen too; phase 4's real-device check may remove it only if it measurably drops frames). The box is sized for 125% at every width, so widening shifts nothing. JS-off readers get the still frame from `<noscript><style is:inline>.hero .name{--name-stretch:125 !important}</style></noscript>`. `is:inline` stops Astro from hoisting and scoping the style out of the `noscript`.
  - `scenes/signal-gl.ts`: `createScope(canvas, color): Renderer | null` (null when `getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true })` fails; `preserveDrawingBuffer` lets tests read pixels, Phase 2b revisits it). Two framebuffer textures ping-pong: each frame draws the previous texture at 0.82 alpha (the afterglow), then the current polyline as a triangle strip 2 CSS px wide with a 1px soft edge in the stroke colour, then blits to the canvas. `Renderer` is `{ draw(samples: number[], amp: number): void; resize(w: number, h: number, dpr: number): void; setColor(c: string): void; dispose(): void }`; the Canvas 2D path in `signal.ts` implements the same shape. On `webglcontextlost`, `preventDefault`, dispose, and replace the canvas with a fresh one on the 2D renderer (a used canvas cannot switch context type).
  - `scenes/signal.ts` `mount`: create the canvas at `devicePixelRatio` capped at 2, sized by a `ResizeObserver`; try `createScope`, else the 2D renderer, and set `data-renderer`. Use 320 points on desktop and 107 on mobile (R19). Read the stroke from `getComputedStyle(root).color` and re-read it on `prefers-color-scheme` change. Draw 2px round joins on a `gsap.ticker` listener; add `IntersectionObserver` and `visibilitychange` pauses. Hide `svg.trace` with `gsap.set(opacity 0)` after the first frame. Run the 1.2 s intro only when the figure is in view at mount. Split the name in `mount` (the harness has already waited for `document.fonts.ready`): `SplitText.create(h1, { type: "chars", charsClass: "char", tag: "span", smartWrap: true, aria: "auto" })`. Chars only, so no `autoSplit` (it re-splits for lines). Return a `hero` motion whose timeline tweens each `.char`'s `--name-stretch` 75 → 125 (`duration: 0.5`, `stagger: { each: 0.5 / chars.length }`) and a plain `{ amp }` object 1 → 0.35 over 0 to 1, all `ease: "none"`, at every width. `cleanup` removes the ticker listener, observers and canvas and calls `split.revert()`. The name sits outside every `[data-animate]` root, so Task 3's `layoutWrites` never sees the split.
  - `home.spec.ts`: move "the name is a two-line expanded plate" under `test.use({ reducedMotion: "reduce" })`; its assertions do not change.
- [ ] **Step 8:** Run `cd web && E2E_PORT=4530 npx playwright test tests/e2e/scene-hero.spec.ts tests/e2e/home.spec.ts tests/e2e/motion.spec.ts tests/e2e/static.spec.ts && npm test && npm run check`. Expected: all pass; 0 errors.
- [ ] **Step 9:** Commit: `Stream the hero signal on a WebGL scope and widen the name with scroll`.

### Task 5: Scene 2, signal becomes state

**Files:**
- Modify: `web/src/scenes/state.ts` (replace stub), `web/src/components/scenes/StateScene.astro`
- Create: `web/tests/unit/scene-state.test.ts`, `web/tests/e2e/scene-state.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`); phase 1 `signalSamples`, `stateSegments`, `stepPath`.
- Produces: StateScene markup with `path.noise[data-motion-only]` (`opacity: 0` in the still frame), `path.step`, strip spans in segment order. The noise starts and ends on the midline (`M0,60` and `L1600,60`), where the thread's hero connector lands. `svg.trace` and `.strip` keep their boxes (thread anchors).

- [ ] **Step 1: Write failing tests.** `scene-state.test.ts` (container API):

```ts
it("carries the hero's noise, tapered to the midline, for the morph", async () => {
  const html = await render(StateScene, {});
  const d = html.match(/<path[^>]*class="[^"]*noise[^"]*"[^>]*d="([^"]+)"/)![1];
  expect(d.startsWith("M0,60 ")).toBe(true);
  expect(d.endsWith(" L1600,60")).toBe(true);
  expect(html).toMatch(/<path[^>]*class="[^"]*noise[^"]*"[^>]*data-motion-only/);
  expect(html).toMatch(/<path[^>]*class="[^"]*step/);
});
it("keeps one step path in the trace", ...);              // exactly one path without data-motion-only inside svg.trace; its d equals stepPath(stateSegments({ seed: 7, count: 24 }), { width: 1600, height: 120 })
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
  expect(await fig.locator("path.step").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
  expect(await fig.locator(".strip span").first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeLessThan(0.05);
});
test("mid-range the noise is part way to the steps", ...);  // w1440: scroll to the pin spacer top + 0.25 × pin length; path.noise d differs from its markup d and from path.step's d; path.step d equals its markup d
test("past its range it is the still frame", ...);          // scrollThrough; frameSnapshot equals the JS-off snapshot; path.step d equals its markup d; path.noise opacity "0"
test("the legend and caption never animate", ...);          // their style attributes stay null throughout scrollThrough
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/scene-state.test.ts && E2E_PORT=4540 npx playwright test tests/e2e/scene-state.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Markup: `path.noise` with `data-motion-only` from `samplesToPath(taper(signalSamples({ seed: 2026, count: 320 })), { width: 1600, height: 120 })`: the hero's seed, so it reads as the same signal; `taper` (private to the component) scales the first and last 16 samples by a linear ramp to 0, so both ends sit on the midline. Draw it under the step path with the same stroke rules and `opacity: 0`. The step path gets `class="step"`. Strip spans get `transform-origin: left center`. `state.ts`, in timeline units, all `ease: "none"` and `immediateRender: true` so the start state shows before the range begins:
  - at 0, `set` noise `opacity: 1` and step `opacity: 0`; from 0 to 0.5, noise `morphSVG: { shape: step }` (the step element, so its `d` is read, never written). Keep left mapped to left: check once with `shapeIndex: "log"` and pin the logged value; try `type: "rotational"` only if the morph kinks.
  - at 0.5, swap: noise `opacity` 1 → 0 and step `opacity` 0 → 1, `duration: 0.01`. The shapes match there, so the swap is invisible.
  - from 0.5, spans `fromTo` `scaleX` 0 → 1, `duration: 0.1`, `stagger: 0.3 / spans.length`, ending by 0.9.

  The morph rewrites only the motion-only noise path, so the still frame's step `d` stays byte-identical (MorphSVG writes its own cubic path data). Apply T4-6.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/static.spec.ts` (same port). Expected: all pass; the phase 1 `scenes.test.ts` passes.
- [ ] **Step 5:** Commit: `Morph the hero's noise into machine state`.

### Task 6: Scene 3, state becomes career

**Files:**
- Modify: `web/src/scenes/career.ts` (replace stub), `web/src/components/scenes/CareerScene.astro`, `web/src/lib/timeline.ts`, `web/tests/unit/timeline.test.ts`
- Create: `web/tests/unit/scene-career.test.ts`, `web/tests/e2e/scene-career.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`); phase 1 `careerBands`.
- Produces: `promoOffset`; wide labels decode from `RUN` (ScrambleText); bands and fills carry `data-order` (chronological index) and `--i` (the same index) in their inline style; `.strip` and `.narrow` carry `--n` (band count). `.wide .strip` and the `.narrow .track`s keep their boxes (thread anchors).

- [ ] **Step 1: Write failing tests.** `timeline.test.ts` adds:

```ts
it("places a promotion as a percent of its band", () => expect(promoOffset(0.5, { startFrac: 0.25, endFrac: 0.75 })).toBe(50));
it("puts a promotion at 0 on a zero-width band", () => expect(promoOffset(0.4, { startFrac: 0.4, endFrac: 0.4 })).toBe(0));
it("survives now in January of the first year", () => {   // T3-3
  const { bands, years } = careerBands([{ company: "Acme", title: "Engineer", start: "2026-01", end: null }], { now: "2026-01" });
  for (const n of [bands[0].startFrac, bands[0].endFrac, ...years.map((y) => y.frac)]) expect(Number.isFinite(n)).toBe(true);
});
```

`scene-career.test.ts`: the narrow `<ol>` has one `li` per band, with a notch per promotion at `promoOffset`'s percent (T4-5); wide bands and narrow fills carry `data-order` 0..n-1 in start order and a matching `--i`; `.strip` and `.narrow` carry `--n`; `animate` toggles `data-animate`.

`scene-career.spec.ts`:

```ts
test("bands start as one even strip, then land on their dates", ...);  // before range (wide at w1440, .fill at w375): band i's box left is within 2px of strip left + i × strip width / n and its width within 2px of strip width / n (less the 2px gap on wide); scrollThrough; frameSnapshot equals JS off; every band's computed style width and left equal the JS-off values
test("wide labels read as state codes, then decode into names", ...);   // w1440: before range every .label reads "RUN"; scrollThrough; each .label's text equals JS off; w375: the narrow link text never changes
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
- [ ] **Step 3: Implement** `promoOffset` and the `Math.max(1, span)` guard; use `promoOffset` for both promotion expressions in `CareerScene.astro`. Ticks get `transform-origin: bottom`. Add `--i` to each band's and fill's inline style, `--n` on `.strip` and `.narrow`, and a start-layout class that only `career.ts` toggles: `.as-strip .band, .as-strip .fill { left: calc(var(--i) * 100% / var(--n)) !important; width: calc(100% / var(--n)) !important; }` (wide bands keep their 2px gap). `!important` beats the phase 1 inline positions.
  - Flip, inside `mount` and in one synchronous block: add `as-strip` to the shown list, `const state = Flip.getState(items)`, remove the class, then `Flip.from(state, { scale: true, ease: "none", duration: 0.25, stagger: 0.35 / n })` and add the returned timeline to the scene timeline at 0. Nothing paints between the toggles, so the reader never sees the class. `scale: true` keeps Flip on transforms; never pass `absolute` (it writes `position` and drops the bands out of flow).
  - Wide labels are `aria-hidden` (readers get the band's `.sr` text), so they may scramble: at mount keep each label's text and set it to `RUN`; as its band lands, `to` `scrambleText: { text: <kept text>, chars: "RUNIDLEDOWN", speed: 0.4 }`, `duration: 0.15`. Scrubbing back restores `RUN`; `cleanup` puts the kept text back. Narrow rows show their link text, which is copy, so it never scrambles.
  - Ticks `scaleY` 0 → 1 as their band lands; years `opacity` 0 → 1 over 0.9 to 1.
  - Build the wide or narrow set by which list is displayed (`offsetParent !== null`); the harness rebuilds at 1024 through the `wide` condition. Flip measures in pixels at mount, so a resize within a mode leaves mid-scrub start offsets stale until the next rebuild; progress 1 is unaffected because Flip ends on cleared transforms.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/about.spec.ts` (same port). Expected: all pass.
- [ ] **Step 5:** Commit: `Flip the state strip into career bands as the reader scrolls`.

### Task 7: Scene 4, how I build with agents

**Files:**
- Modify: `web/src/scenes/agents.ts` (replace stub), `web/src/components/scenes/AgentGraph.astro`, `web/src/lib/graph.ts`, `web/tests/unit/graph.test.ts`
- Create: `web/tests/unit/scene-agents.test.ts`, `web/tests/e2e/scene-agents.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "pinned"`, `length: 3`); phase 1 `agentGraph`.
- Produces: `stageOf`; `data-stage` on every commit, review dot, node and branch path, and on each stage `li`; one `span.indicator[data-motion-only][aria-hidden]` per `li` (`opacity: 0` in the still frame); JS-created `path.draw[data-motion-only]` clones of the trunk and branch paths and one `circle.token[data-motion-only]` per branch. `svg.graph.h` and `svg.graph.v` keep their boxes (thread anchors).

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

`scene-agents.test.ts`: every graph `circle` and branch path has `data-stage` in 1..6, and the trunk has `data-stage="1"`; six `li[data-stage]` in order; six indicators, all `aria-hidden` and `data-motion-only`; the stage `h3` and `p` carry no `style` (text never animates).

`scene-agents.spec.ts`:

```ts
test("stages reveal in order while pinned", ...);   // w1440: before range, [data-stage="2"] circles opacity < 0.05; scroll to spacer top + 1.5 viewports; stage 3 circles opacity 1, stage 5 < 0.05
test("strokes draw from the left as the stages pass", ...);   // w1440: before range every path.draw has a drawn length < 1% (stroke-dasharray first value) and every original path.line opacity "0"; at spacer top + 1.5 viewports the trunk clone is between 30% and 70% drawn; w375 same at mid inline range
test("a token travels each branch", ...);   // w1440: at stage 3 each circle.token is visible and its centre lies within 3px of its branch path (isPointInStroke with a 6px stroke probe), and it is further along than at stage 2
test("rests on the still frame with every indicator hidden", ...);   // scrollThrough; frameSnapshot equals JS off on / and /agents; every path.line opacity "1" with stroke-dasharray "none"; every path.draw and circle.token opacity "0"
test("stage text stays at full contrast all the way through", ...);  // during scrollThrough, axe color-contrast on [data-scene="agents"] has no violations at three scroll points
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/graph.test.ts tests/unit/scene-agents.test.ts && E2E_PORT=4560 npx playwright test tests/e2e/scene-agents.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `stageOf` (main axis x for horizontal and y for vertical, 0.5-unit tolerance) and the attributes for both SVG orientations. Graph circles get `transform-box: fill-box; transform-origin: center`. In `agents.ts`, for the shown `svg.graph`, clone the trunk and each branch `path.line` into `path.draw` with `data-motion-only`, inserted right after its original (same class, so the same stroke rules). Timeline of six 1-unit stages, all `ease: "none"`, `immediateRender: true`:
  - originals `set` to `opacity: 0` at 0; trunk clone `fromTo` `drawSVG` `"0% 0%"` → `"0% 100%"` over 0 to 6; branch clones the same over 1 to 4.5 (orchestrator fan-out to merge).
  - tokens: one 4-unit-radius `circle.token` per branch in `--accent-ink`, `opacity` 0 → 1 at 1, `motionPath: { path: branch, align: branch, alignOrigin: [0.5, 0.5] }` over 1 to 4.5 (riding just behind the drawing head), `opacity` → 0 at 4.5.
  - at k − 1, `[data-stage=k]` circles `fromTo` `{opacity: 0, scale: 0.4}` → `{opacity: 1, scale: 1}`, `duration: 0.4`; the task node (stage 1) starts visible.
  - indicator k `opacity` 0 → 1 at k − 1 and back to 0 at k, `duration: 0.15`. The indicator is a 3px by 1em bar in `--accent-ink` before the stage number, absolutely positioned so it takes no layout.
  - at 5.99, swap: originals `opacity` 0 → 1 and clones 1 → 0, `duration: 0.01`.

  The originals keep `vector-effect: non-scaling-stroke`. DrawSVG measures length in user units, so on a scaled graph the clone's dash can run slightly ahead of or behind the stroke mid-scrub; the swap at the end hides any shortfall. Check it by eye at 1440 and 375, and report any visible gap before the swap. Stage text never dims, so axe stays clean.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/agents.spec.ts tests/e2e/static.spec.ts` (same port). Expected: all pass.
- [ ] **Step 5:** Commit: `Draw the agent graph stage by stage`.

### Task 8: Pinned case-study visuals

**Files:**
- Modify: `web/src/scenes/work.ts` (replace stub), `web/src/components/work/WorkVisual.astro`, `web/src/components/work/visuals/Briefing.astro`, `Pairing.astro`, `MachineState.astro`, `Pipeline.astro`, `web/tests/unit/work.test.ts`
- Create: `content/example/work/line-status-board.md`, `web/tests/e2e/scene-work.spec.ts`

**Interfaces:**
- Consumes: Task 3 contract (`kind: "aside"`, `trigger` = `.body`); the `.visual` scene root Task 3 added.
- Produces: `data-step` / `data-step-out` groups per visual, with the still frame unchanged; JS-created `[data-motion-only]` clones of each step's stroked shapes, drawn before the group fades in.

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
test("each step's outline draws before it fills", ...);   // w1440: in the first quarter of step 2's unit, step 2's clones are part drawn (dasharray set) and the group opacity < 0.5; after scrollThrough every clone opacity "0"
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/work.test.ts && E2E_PORT=4570 npx playwright test tests/e2e/scene-work.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Steps, each a `<g data-step>` around existing shapes:
  - **Briefing:** 1 the heading bar; 2 to 4, each paragraph block with its chip.
  - **Pairing:** 1 the gateway and its rings; 2 the dashed arc; 3 the browser; 4 the check and the green LED fill.
  - **MachineState:** 1 the machine; 2 the strip; 3 the axis; 4 the green lamp. Add an amber lamp at the same spot with `data-step-out="4"` and `opacity: 0` in CSS.
  - **Pipeline:** lane i's new block is step i (1 to 5); labels, old blocks and connectors are always visible.

  `WorkVisual` CSS: `.work-visual * { vector-effect: non-scaling-stroke }`. The `work.ts` timeline gives each step 1 unit. For each step, `work.ts` clones the group's stroked shapes (`path`, `rect`, `line`, `circle` with a computed stroke other than `none`) into a motion-only overlay group; the clones `drawSVG` `"0%"` → `"100%"` over k − 1 to k − 0.6, then `[data-step=k]` goes `fromTo` `opacity` 0 → 1 over k − 0.6 to k − 0.2 and the clones fade out with it. `[data-step-out=k]` is `set` to `opacity: 1` at 0, then goes to 0 at k − 1 over 0.5. Add `line-status-board.md`: invented, `visual: machine-state`, `featured: false`, `order: 4`, a `visual_alt`, a summary, a generic stack and two `##` sections (T2-2).
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/work.spec.ts tests/e2e/static.spec.ts tests/e2e/motion.spec.ts` (same port) and `CONTENT_SET=example npm run build`. Expected: all pass; the build lists `/work/line-status-board/`.
- [ ] **Step 5:** Commit: `Pin case-study visuals and step them with the story`.

### Task 12: The signal thread (wave 2)

Numbered last so Tasks 9 to 11 keep their numbers; it runs in wave 2 beside Tasks 4 to 8.

**Files:**
- Modify: `web/src/scenes/thread.ts` (replace stub)
- Create: `web/src/lib/thread.ts`, `web/tests/unit/thread.test.ts`, `web/tests/e2e/scene-thread.spec.ts`

**Interfaces:**
- Consumes: Task 3 `ThreadModule`, `MountedScene`, `SCRUB`, helpers; the frozen thread anchors (DOM contract), which exist in phase 1 markup, so this task does not wait for Tasks 4 to 7.
- Produces: `connectorPath`, `connectorRange`; the `svg.thread` overlay with three `path.connector`s and one `circle.head` per connector on `/`.

- [ ] **Step 1: Write failing unit tests** in `thread.test.ts`:

```ts
it("draws a straight drop when both ends sit on the rail", () =>
  expect(connectorPath({ x: 1420, y: 300 }, { x: 1420, y: 1500 }, 1420)).toBe("M1420,300 V1500"));
it("routes through the rail with rounded corners", ...);    // from { x: 160, y: 900 } to { x: 160, y: 1600 }, rail 80: starts "M160,900", ends "160,1600", every x in [80, 160], two Q corners on each side of the vertical leg
it("never rounds a corner past half its shorter leg", () =>   // the 10px legs cap the radius at 5
  expect(connectorPath({ x: 90, y: 0 }, { x: 90, y: 400 }, 80).startsWith("M90,0 H85 Q80,0 80,5")).toBe(true));
it("ranges a free connector from mid-viewport to mid-viewport", () =>
  expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: -Infinity, before: Infinity })).toEqual({ start: 600, turn: 1600, end: 1800 }));
it("waits for the previous pin to release", () =>
  expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: 900, before: Infinity }).start).toBe(900));
it("finishes before the next pin starts", () =>
  expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: -Infinity, before: 1700 })).toEqual({ start: 600, turn: 1600, end: 1700 }));
it.each(Array.from({ length: 200 }, (_, i) => i))("keeps after ≤ start < turn < end ≤ before when the gap is a fifth of the viewport or more (case %i)", ...);
// seeded random fromY, toY, vh, after and before with before − after ≥ vh / 5
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/thread.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lib/thread.ts`:
  - `connectorPath`: `M from`, `H` to the rail, `V` to `to.y`, `H` to `to.x`, with quadratic `Q` corners of radius `min(r, half the shorter adjoining leg)`; `"M x,y V y2"` when both ends sit on the rail. One decimal, like `samplesToPath`.
  - `connectorRange`, in scroll pixels: `start = max(fromY − vh/2, after)`; `turn = max(toY − vh/2, start + vh/10)`; `end = min(turn + vh/4, before)`; then if `end − turn < vh/20`, `turn = end − vh/20`; then if `turn − start < vh/20`, `start = turn − vh/20`. The head lands as the next line reaches the viewport middle, and the tail is in before the next pin starts.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Write failing e2e** `scene-thread.spec.ts`:

```ts
test("the thread is decoration on / only", ...);         // w1440 and w375: one svg.thread[data-motion-only][aria-hidden="true"] with 3 path.connector; 0 on /agents and a work page; 0 under reduced motion, JS off and an aborted harness
test("connector ends sit on their anchors", ...);        // each end lies inside its anchor box and within 2px of its vertical middle (left-end anchors: within 2px of the left edge too). w375 at scroll 0. w1440: hero → state at scroll 0; state → career after the state pin releases; career → agents after the career pin releases
test("the ends follow a resize", ...);                    // w1440 → 1280 (same mode) and 1440 → 767 → 1440: the anchor check passes again
test("a connector draws to the next line, then retracts into it", ...);  // w1440: state trace middle at 70% of the viewport -> hero → state visible, stroke-dasharray first value > 0; at the state pin's start -> hidden
test("a dot rides each drawing head", ...);                // w1440, mid head phase of hero → state: circle.head visible, its centre within 2px of the connector point at the drawn length
test("no connector shows while a section is pinned", ...); // w1440: spacer top + 200 for each pin -> every connector and head visibility "hidden"
test("scrolled past, nothing remains", ...);              // scrollThrough -> every connector hidden
test("connectors stay in the margins", ...);              // w1440 and w375: for each connector, scroll its end anchor to 70% of the viewport; every point every 8px along it that is in the viewport: elementsFromPoint has no h1, h2, h3, p, li, a, figcaption, button, summary
```

- [ ] **Step 6:** Run `cd web && E2E_PORT=4575 npx playwright test tests/e2e/scene-thread.spec.ts`. Expected: FAIL (stub draws nothing).
- [ ] **Step 7: Implement** `scenes/thread.ts` `mount(scenes, ctx)`:
  - Connect consecutive scenes in the order signal, state, career, agents, skipping any not mounted.
  - Overlay: an `svg.thread` with `data-motion-only` and `aria-hidden="true"`, appended to `body`, styled inline `position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 1; color: var(--fg)`. It is absolutely positioned and 1px, so inserting it shifts nothing. Paths: `fill: none; stroke: currentColor; stroke-width: 2px; stroke-linecap: butt` (round caps would leave a dot at zero length).
  - `measure()`: anchors per the Motion Design thread table, in page pixels relative to the overlay's own box (read `svg.getBoundingClientRect()`, so the containing block does not matter). Pinned anchors follow the Motion Design rule (`st.end` for a connector's start, `st.start` for its end, plus the anchor's offset in the pin target, which never changes while pinned). Rails: right `clientWidth − gutter / 2` (`--gutter` from `:root`), left half the state figure's left edge. Write each connector's `d` and its `connectorRange` (`after` = the previous scene's `st.end` if it is pinned or the hero, else `-Infinity`; `before` = the next scene's `st.start` if pinned, else `Infinity`).
  - One ScrollTrigger per connector, created after every scene's, with `refreshPriority: -1`, `start`/`end` functions returning the latest range (the first connector's `start` calls `measure()`, so every refresh re-measures after the scene triggers), `scrub: SCRUB`, and `animation` a proxy `{ p }` 0 → 1, `ease: "none"`. Its `onUpdate` sets the connector's `drawSVG` to `` `${tail * 100}% ${head * 100}%` `` with `head = clamp(p / k)`, `tail = clamp((p − k) / (1 − k))`, `k = (turn − start) / (end − start)`, and `visibility: hidden` when `head` is 0 or `tail` is 1. The same `onUpdate` places the connector's `circle.head` (r 3, `fill: currentColor`) with `gsap.set(dot, { motionPath: { path: connector, align: connector, alignOrigin: [0.5, 0.5], start: head, end: head } })`, hidden with the connector and once `head` is 1. `gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin)`.
  - `cleanup` removes the overlay; the harness's matchMedia revert kills the triggers.
- [ ] **Step 8:** Run the Step 6 command plus `npx playwright test tests/e2e/motion.spec.ts tests/e2e/home.spec.ts tests/e2e/static.spec.ts` (same port) and `npm test && npm run check`. Expected: all pass; 0 errors. Look at `/` at 1440 and 375 while scrolling and report whether each join looks continuous.
- [ ] **Step 9:** Commit: `Carry the signal thread between scenes`.

### Task 9: View transitions and split feature titles

**Files:**
- Modify: `web/src/styles/global.css`, `web/src/components/work/WorkFeature.astro`, `web/src/pages/work/[slug].astro`, `web/src/pages/index.astro` (pass `animate` to `WorkFeature` only), `web/src/scenes/title.ts` (replace stub), `web/tests/e2e/home.spec.ts` ("scenes appear in story order" selector only)
- Create: `web/tests/e2e/transitions.spec.ts`, `web/tests/e2e/scene-title.spec.ts`

**Interfaces:**
- Consumes: home features and work pages (Tasks 3, 8); Task 3 contract (`kind: "inline"`).
- Produces: `view-transition-name: work-title-<slug>` on the feature title and the work page `h1`; `work-visual-<slug>` on the feature visual and the work page `.visual`'s `svg`. `WorkFeature` takes `animate?: boolean`; when true its `h3` is a scene root (`data-scene="title" data-frame="final" data-animate`) and its link splits into `span.word` pieces. The work page `h1` is not split: it is in view at load, so a split intro would flash a painted heading, and the view transition already morphs it.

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

`scene-title.spec.ts`, at every width:

```ts
test("each feature title link keeps one accessible name", async ({ page }, info) => {
  await page.goto("/"); await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
  for (const h of await page.locator('#work [data-scene="title"]').all()) {
    const title = (await h.textContent())!.replace(/\s+/g, " ").trim();
    await expect(h.getByRole("link", { name: title, exact: true })).toHaveCount(1);
    expect(await h.locator(".word").count()).toBeGreaterThan(0);
    expect(await h.locator(".word").evaluateAll((ws) => ws.every((w) => w.closest("[aria-hidden='true']")))).toBe(true);
  }
});
test("title words rise in order and rest on the still frame", ...);   // before range: the first title's last .word translateY > 0; scrollThrough; frameSnapshot equals JS off; each title link box equals its JS-off box within 0.5px
test("split titles keep axe clean", ...);                             // AxeBuilder on #work with no violations at the first title's range start, middle and end
test("a focused title link is in view at full size", ...);            // w1440: focus the first title link at scroll 0; after 1 s it is in the viewport and its last .word translateY is 0
test("reduced motion and no JS leave titles unsplit", ...);           // 0 .word; link text equals the title
```

- [ ] **Step 2:** Run `cd web && E2E_PORT=4580 npx playwright test tests/e2e/transitions.spec.ts tests/e2e/scene-title.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `global.css`: `@view-transition { navigation: auto; }`; `::view-transition-group(*) { animation-duration: 0.3s; }`; and under `prefers-reduced-motion: reduce`, `::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }`. The existing `*` rule does not reach these pseudo-elements. Names go in inline `style` from the slug. T1-2: fold `.prose h2` and `.prose h3` into selector lists with `.t-heading` and `.t-subhead`, including the breakpoint blocks.
  - Titles: `index.astro` passes `animate` to each `WorkFeature`. `title.ts` `mount` splits the root's link (never the `h3`: `aria: "auto"` ignores nested semantics, so the label must sit on the link) with `SplitText.create(link, { type: "words", wordsClass: "word", tag: "span", mask: "words", aria: "auto" })`; words only, so no `autoSplit`. Timeline: words `fromTo` `yPercent` 100 → 0, `duration: 0.5`, `stagger: 0.5 / words.length`, `ease: "none"`, `immediateRender: true`. No opacity, so visible words stay at full contrast. `cleanup` calls `split.revert()`. Check by screenshot that the word masks clip no ascender or descender at 1440 and 375; if they do, report it rather than adding padding that moves the title.
  - `home.spec.ts`: the story-order test selects `figure[data-scene]`, so title roots do not change its list.
- [ ] **Step 4:** Run the Step 2 command plus `npx playwright test tests/e2e/work.spec.ts tests/e2e/home.spec.ts tests/e2e/static.spec.ts tests/e2e/motion.spec.ts` (same port). Expected: all pass; the `layoutWrites` report now includes title roots.
- [ ] **Step 5:** Commit: `Morph case-study titles across pages and split feature titles`.

### Task 10: Quality gates for motion

**Files:**
- Modify: `web/tests/e2e/static.spec.ts`, `.github/workflows/ci.yml`
- Create: `web/tests/e2e/perf.spec.ts`

**Interfaces:**
- Consumes: everything above; helpers (Task 3); budget output (Task 2).
- Produces: phase 2 gates in CI on both sets: blocking for still frames, JS off, reduced motion and LCP element; warn-level (`PERF_GATES`) for CLS and the budgets.

- [ ] **Step 1: Write the failing gates.** Add to `static.spec.ts`, inside the existing describes:

```ts
// without JavaScript
test(`${r} keeps the hero name at 125% and draws no canvas`, ...);   // routes with h1.name; 0 canvas, 0 svg.thread, 0 .char, 0 .word on every route
// reduced motion
test(`${r} starts no harness and loads no motion code`, ...);        // after 2.5 s: no data-motion, no html.lenis, 0 .pin-spacer, 0 canvas, 0 svg.thread, 0 .char, 0 .word, jsResources equal /about's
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
for (const r of ["/", "/agents", ...workRoutes]) test(`${r} CLS with motion while scrolling`, ...);   // w1440, w768 and w375: waitForMotion, scrollThrough, layoutShift; always attached to test.info(); asserted < 0.02 only when perfLevel(process.env.PERF_GATES) is "error"
test("first paint shows the still frames before GSAP arrives", ...);  // page.route delays every chunk but the entry scripts by 3 s; at DOMContentLoaded + 500 ms every [data-scene] is visible with data-frame final and no data-motion
```

- [ ] **Step 2:** Run `cd web && E2E_PORT=4590 npx playwright test tests/e2e/static.spec.ts tests/e2e/perf.spec.ts`. Expected: the new tests pass on the merged wave 2 branch, and the CLS tests pass at the default `warn` while attaching their numbers. A failure is a scene defect: report it to the lead with the route, width and assertion, and fix only test plumbing here.
- [ ] **Step 3: CI.** Raise the `web` job's `timeout-minutes` to 45. The existing steps already run e2e, budget and lhci on both sets; add nothing else. Run `actionlint` if available; otherwise `npx --yes action-validator .github/workflows/ci.yml` or report that neither ran.
- [ ] **Step 4: Verify both sets**, from `web/`:
  - `CONTENT_SET=example npm run build && npm run budget && npm run lhci`: both exit 0 at `PERF_GATES=warn`; lhci's accessibility and best-practices assertions pass (they stay `error`). Estimate (gzip of the minified builds, measured 2026-12-09: core 28.5, ScrollTrigger 18.0, Flip 9.7, MotionPath 9.7, MorphSVG 9.6, Lenis 6.3, ScrambleText 4.0, SplitText 3.7, DrawSVG 2.2, plus about 15 KB of boot, harness, scenes, the WebGL renderer, thread and the lib code they pull): `/` about 108 KB, `/agents` about 70 KB, work pages about 58 KB, other routes about 1 KB. Report every route's `initial` and `total`, each lhci category score, CLS and LCP per route, and `/`'s mobile performance score: they are Phase 2b's baseline.
  - `CONTENT_SET=real npm run build && npm run budget && npm run lhci`: same.
  - `CONTENT_SET=real E2E_PORT=4591 npx playwright test`: all pass.

  Performance numbers over target are expected and only warn. Accessibility or best-practices under 0.95 is a defect: report the route and audit to the lead. Do not loosen an assertion.
- [ ] **Step 5:** Commit: `Gate motion on still frames and report its cost`.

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

On the merged branch, from a clean checkout after `npm ci` with Playwright browsers installed: `npm run check` 0 errors; `npm test` all pass; `npm run e2e` all pass at 375, 768 and 1440, including the motion, no-JS, reduced-motion, dark and transition passes; `CONTENT_SET=real` e2e all pass; for both sets, `npm run budget` and `npm run lhci` exit 0 at `PERF_GATES=warn` with accessibility and best-practices at 0.95 or more, and their numbers are recorded for Phase 2b. After a local e2e run, nothing listens on the run's `E2E_PORT`. The banned-terms grep is clean on files, added lines and commit messages. CI is green on `rewrite`. The lead views `/`, `/agents` and one work page at 1440 and 375 with motion on and with reduced motion, checks the hero name and feature titles for clipped glyphs, and checks that each thread join looks continuous. Phase 3 gets its own plan.

---

## Phase 2b: Motion performance pass

Runs after phase 2's final review and push, on `rewrite`. It turns every performance gate back to `error` and optimizes until they pass on both content sets. Goal: every route ≤ 90 KB total JS gzip and ≤ 5 KB initial; Lighthouse mobile performance ≥ 0.95; CLS ≤ 0.02; LCP ≤ 1500 ms. Every phase 2 behaviour test keeps passing unchanged, unless a task here names the test it changes and why. The real-device check (60 fps on a mid-range phone, Lenis on or off) stays in phase 4.

Waves: 2b-A = Task 13 (measure). 2b-B = Tasks 14 and 15 (disjoint claims). 2b-C = Task 16 (fix and flip the gates), alone.

### Task 13: Motion cost report

**Files:**
- Create: `web/scripts/chunk-report.mjs`, `web/tests/unit/chunk-report.test.ts`, `web/tests/e2e/perf-motion.spec.ts`
- Modify: `web/astro.config.mjs` (hidden source maps only when `REPORT_SOURCEMAP=1`), `web/package.json` (script `report:chunks`)

**Interfaces:**
- Consumes: `reachableChunks`, `htmlRoutes` (Task 2); helpers (Task 3); `test-results/layout-writes.json` (Task 3).
- Produces: `attribute(map: { sources: string[]; sourcesContent?: string[] }, gzipBytes: number): { pkg: string; bytes: number }[]` (splits a chunk's gzip size across `node_modules` packages and `src/` files by source length); `npm run report:chunks` prints per route the gzip KB per package (`gsap/MotionPathPlugin`, `lenis`, `src/scenes/agents.ts`, …); `perf-motion.spec.ts` attaches frame metrics.

- [ ] **Step 1: Write failing unit tests** in `chunk-report.test.ts`:

```ts
it("splits a chunk by source length", () =>
  expect(attribute({ sources: ["../node_modules/gsap/Flip.js", "../src/scenes/career.ts"], sourcesContent: ["x".repeat(300), "x".repeat(100)] }, 4000))
    .toEqual([{ pkg: "gsap/Flip", bytes: 3000 }, { pkg: "src/scenes/career.ts", bytes: 1000 }]));
it("names a package by its folder, a gsap plugin by its file", ...);   // node_modules/lenis/dist/lenis.mjs -> "lenis"; node_modules/gsap/MotionPathPlugin.js -> "gsap/MotionPathPlugin"
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/chunk-report.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `attribute` and the report; `REPORT_SOURCEMAP=1` sets `vite.build.sourcemap: "hidden"` so maps exist without a `sourceMappingURL` comment. `perf-motion.spec.ts` (w375 and w1440, `/` and `/agents`): CPU throttled 4× through CDP `Emulation.setCPUThrottlingRate`, observe `long-animation-frame` during `scrollThrough`, attach the count over 50 ms and over 200 ms, the p95 duration and the hero's `data-renderer`. It never fails in this task.
- [ ] **Step 4:** Run Step 2's command, then `REPORT_SOURCEMAP=1 CONTENT_SET=example npm run build && npm run report:chunks && E2E_PORT=4593 npx playwright test tests/e2e/perf-motion.spec.ts`. Expected: all pass. Paste the per-route table and the frame metrics into the report; they decide Task 14's order.
- [ ] **Step 5:** Commit: `Report motion cost per chunk and per frame`.

### Task 14: Trim the motion bundle to budget

**Files:**
- Modify: `web/src/scenes/career.ts`, `web/src/scenes/agents.ts`, `web/src/scenes/thread.ts`, `web/src/scenes/harness.ts`, `web/src/scenes/boot.ts`, `web/tests/unit/boot.test.ts`
- Create: `web/src/lib/path-point.ts`, `web/src/lib/scramble.ts`, `web/tests/unit/path-point.test.ts`, `web/tests/unit/scramble.test.ts`

**Interfaces:**
- Consumes: Task 13's table.
- Produces: `placeOnPath(path: SVGGeometryElement, frac: number): { x: number; y: number }` (one `getPointAtLength`); `scrambleFrame(target: string, from: string, progress: number, seed: number, chars: string): string` (deterministic per seed; at 1 returns `target`, at 0 `from`). Behaviour unchanged; the scene e2e specs are the guard.

- [ ] **Step 1: Write failing unit tests**:

```ts
it("returns the target at 1 and the start at 0", () => {
  expect(scrambleFrame("Acme", "RUN", 1, 3, "RUNIDLEDOWN")).toBe("Acme");
  expect(scrambleFrame("Acme", "RUN", 0, 3, "RUNIDLEDOWN")).toBe("RUN");
});
it("reveals from the left as progress grows", ...);   // at 0.5 the first half of the target is settled
it("places a point at a fraction of a path", ...);    // jsdom stub of getTotalLength/getPointAtLength: frac 0.25 asks for length × 0.25
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/path-point.test.ts tests/unit/scramble.test.ts`. Expected: FAIL.
- [ ] **Step 3: Trim in this order, rebuilding and running `npm run budget` after each, and stop once every route is under budget** (estimates from Task 10: `/` about 108 KB):
  1. MotionPath (about 9.7 KB): tokens and the thread head dot move with `placeOnPath` in an `onUpdate`.
  2. Flip (about 9.7 KB): career bands tween `x` and `scaleX` from the same `as-strip` boxes, measured with `getBoundingClientRect` before and after the class toggle.
  3. ScrambleText (about 4 KB): labels use `scrambleFrame` from a proxy tween's `onUpdate`.
  4. If `/` is still over: stop and report to the lead (Lenis, at about 6.3 KB, is the next candidate, and dropping it needs a ruling).

  Also check Task 13's table for chunks a route never runs (e.g. graph code reachable from a work page); move such imports behind the dynamic import of the scene that uses them. `boot.ts` starts each scene's import when its root comes within one viewport (`IntersectionObserver`, `rootMargin: "100% 0px"`) instead of all on idle, so phones parse less before the first scroll; `boot.test.ts` gains `it("imports a scene when its root nears the viewport")` with a fake observer.
- [ ] **Step 4:** Run Step 2's command, `npm run budget` with `PERF_GATES=error`, and `E2E_PORT=4594 npx playwright test tests/e2e/scene-career.spec.ts tests/e2e/scene-agents.spec.ts tests/e2e/scene-thread.spec.ts tests/e2e/motion.spec.ts`. Expected: budget exits 0; all specs pass unchanged.
- [ ] **Step 5:** Commit: `Trim motion plugins to the route budget`.

### Task 15: Hero quality tiers

**Files:**
- Modify: `web/src/scenes/signal.ts`, `web/src/scenes/signal-gl.ts`, `web/tests/e2e/scene-hero.spec.ts`
- Create: `web/src/scenes/tier.ts`, `web/tests/unit/tier.test.ts`

**Interfaces:**
- Produces: `pickTier(o: { dpr: number; cores: number; saveData: boolean; mobile: boolean }): "high" | "mid" | "low"` and `stepDown(t: Tier, frameMs: number[]): Tier` (median of the last 60 frames over 20 ms drops one tier). `high`: WebGL2 with afterglow at dpr ≤ 2. `mid`: WebGL2 without afterglow at dpr ≤ 1.5. `low`: Canvas 2D at dpr 1, 30 samples drawn per second. The canvas carries `data-tier`.

- [ ] **Step 1: Write failing tests.** `tier.test.ts`:

```ts
it("starts low on save-data or two cores", () => {
  expect(pickTier({ dpr: 3, cores: 8, saveData: true, mobile: true })).toBe("low");
  expect(pickTier({ dpr: 2, cores: 2, saveData: false, mobile: true })).toBe("low");
});
it("starts phones at mid and desktops at high", ...);
it("steps down once on slow frames and never below low", ...);   // 60 × 25 ms: high -> mid; low stays low; 60 × 12 ms: unchanged
```

`scene-hero.spec.ts` adds "a slow device steps down to Canvas 2D" (addInitScript sets `hardwareConcurrency` 2: `data-tier` "low", `data-renderer` "2d") and "CPU throttled 6× steps down within 3 s" (CDP throttling at w375: `data-tier` falls below its start). The afterglow test reads pixels from a `frame` event the renderer dispatches after each draw, since `preserveDrawingBuffer` goes off.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/tier.test.ts && E2E_PORT=4595 npx playwright test tests/e2e/scene-hero.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the tiers; turn `preserveDrawingBuffer` off; dispatch `new Event("frame")` on the canvas after each draw. Stepping down swaps the renderer in place the way a lost context does.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass, including the phase 2 hero tests.
- [ ] **Step 5:** Commit: `Tier the hero signal by device and frame time`.

### Task 16: Fix layout shift and turn the gates on

**Files:**
- Modify: `web/scripts/budget-lib.mjs` (`perfLevel` default `"error"`), `web/tests/unit/budget.test.ts`, `web/tests/e2e/perf-motion.spec.ts` (thresholds), plus the scene or page files Tasks 13 to 15 show causing CLS or LCP regressions; the lead lists them in the brief (this task runs alone in its wave).

**Interfaces:**
- Produces: every performance gate at `error` by default; `PERF_GATES=warn` stays available for local runs.

- [ ] **Step 1: Write failing tests.** In `budget.test.ts`, `it("errors by default after phase 2b", () => expect(perfLevel(undefined)).toBe("error"))` replaces the warn default test. In `perf-motion.spec.ts`, assert at 4× CPU on w375 and w1440: no long animation frame over 200 ms during `scrollThrough` on `/` and `/agents`.
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/budget.test.ts tests/unit/lighthouserc.test.ts && E2E_PORT=4596 npx playwright test tests/e2e/perf.spec.ts tests/e2e/perf-motion.spec.ts`. Expected: FAIL on the default; any CLS or frame failures are the work list.
- [ ] **Step 3: Fix** each failure at its cause: reserve boxes for anything inserted after paint, keep the name's `contain: layout paint` box, move layout writes Task 3's `layoutWrites` report lists to transforms where they shift content, and shorten long frames found in Task 13's metrics. Never raise a threshold.
- [ ] **Step 4:** Run, for both sets, `npm run build && npm run budget && npm run lhci`, then `npm run e2e` and `CONTENT_SET=real E2E_PORT=4597 npx playwright test`. Expected: all exit 0 at `error`: every route ≤ 90 KB total and ≤ 5 KB initial, Lighthouse mobile performance ≥ 0.95, CLS ≤ 0.02, LCP ≤ 1500 ms.
- [ ] **Step 5:** Commit: `Turn motion performance gates back on`.

Phase 2b exit: from a clean checkout, every gate at `error` passes on both content sets, CI is green on `rewrite`, and the lead views `/` at 1440 and 375 to confirm the motion still matches phase 2.
