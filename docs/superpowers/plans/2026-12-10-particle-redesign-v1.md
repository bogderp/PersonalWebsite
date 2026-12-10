# Particle Redesign v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the industrial phase 2 site with "one set of particles, many shapes": a data-driven scroll story on `/` where one WebGL2 GPGPU particle cloud morphs between a formation per beat, beside real HTML copy and a fixed act/beat timeline, with every other page re-skinned in the same palette, the resume served as a static PDF from the content set, and every fallback (no JS, no WebGL2, reduced motion) showing per-beat posters.

**Architecture:** The story (acts → beats) is a Zod-validated `story.yaml` per content set; `index.astro` renders every beat as static HTML with a poster slot, and a fixed `<nav>` timeline of plain anchors. After first paint an idle boot warms the GPU in a worker and dynamically imports the director, which ports the spike's raw WebGL2 engine (position/velocity ping-pong, no three.js), builds formations per act in a worker, and maps scroll progress through each beat to the morph between that beat's formation and the next. Formations are code registered by id in a fixed table (`particles/ids.ts`); per-formation shader behaviour lives in one GLSL module per mode so formation tasks never share a file. GSAP, the scene harness and the industrial components are retired.

**Tech Stack:** Node 26, Python 3.15 with FastAPI and stdlib `smtplib`/`sqlite3` (contact endpoint), Astro 7 (static), TypeScript 6.0.3, Tailwind v4, raw WebGL2 (GLSL ES 3.00), Lenis 1.3, Vitest, Playwright, axe, Lighthouse CI 0.17, nginx-unprivileged, sharp (dev only, poster encoding).

**Spec:** `docs/superpowers/specs/2026-12-10-particle-redesign-design.md` (THE SPEC, including its "Going deeper" section, commit 7d0a8e8, and its "Contact" section, commit 32b184d). It supersedes the Frontend and Resume PDF sections of `docs/superpowers/specs/2026-12-09-site-rewrite-design.md`; the rest of that older spec (content sets, API, containers, deploy, copy rules, tests) still binds. Port source, read-only, never merged: `.claude/worktrees/agent-af83f3d5e9d22120b/web/src/lab/particles/{engine,formations,shaders,skyline,main}.ts` and `web/src/pages/lab/particles.astro` (branch `spike-particles`).

## Global Constraints

- Workers start in their own worktree: check out `rewrite` at the lead's current sha first (worktrees default to `master`). Work only in the files your task claims; if you need another file, stop and ask the lead.
- The repo is public. No employer-confidential material, customer names, internal codes, ticket or PR numbers anywhere: content, tests, comments, commit messages. Employer names appear only where `content/real/` already uses them (Yello, Hunt Club, Popular Pays by Lightricks, Matrix, Michigan State). The lead's banned-terms grep runs on every merge.
- Copy rules (old spec): sentence case; a result line without a confirmed number is omitted, not stubbed; unconfirmed employer detail is never committed.
- Check current docs through Context7 before writing against Astro, Lenis, Playwright, Lighthouse CI, Vite workers or sharp APIs. Verified for this plan (2026-12-10): lhci `assert.assertMatrix: [{ matchingUrlPattern, assertions }]` applies each entry to URLs matching its regex.
- No three.js, no GSAP on `/`, no client router, no React in v1. Lenis stays. Raw WebGL2 only.
- **Budgets, all at `error`** (`perfLevel` already defaults to `"error"`; never set `PERF_GATES=warn` in CI or to get a task green): `/` total JS ≤ 90 KB gzip and initial JS ≤ 5 KB; every other route ≤ 90 KB total and ≤ 5 KB initial (their current budget values, never raised); formation data for `/` ≤ 150 KB gzip; LCP ≤ 1500 ms; CLS ≤ 0.02; Lighthouse mobile performance ≥ 0.90 on `/` and ≥ 0.95 elsewhere; accessibility and best-practices ≥ 0.95 everywhere; axe blocking. Software GL (SwiftShader, llvmpipe) starts at the lowest quality level; gates are not loosened to pass on it.
- Fallbacks are blocking: with JS off, with `prefers-reduced-motion: reduce`, without WebGL2, or when the engine fails, every beat's text and poster show, timeline anchors work, and nothing blanks the page. Reduced motion loads no engine code at all.
- **No contact details ship** (spec Contact): no email address, phone number or `mailto:` in HTML, JS, JSON, the content sets, the API image or API responses. `contact.email` leaves the schema and both sets (Task 9); the build output scan fails the build and the budget step on any hit (Task 9). The owner is reached only through `POST /api/contact`; its recipient and SMTP credentials live only in environment variables. GitHub and LinkedIn stay as profile links. The owner's own `resume.pdf` is exempt from the scan.
- Particles never make copy harder to read; all copy is HTML; the canvas is `aria-hidden`.
- Both themes follow the system setting (no toggle). Dark ground `#08080c`, light ground `#f5f3ee`; text neutrals: dark `#ecebe6` (muted `#a3a29c`), light `#16161c` (muted `#5c5b57`). An act's `c1` must reach 4.5:1 and `c2` 3:1 against its theme's ground.
- Frame-rate independent: integration step ≤ 1/110 s, at most 3 substeps, `dt` clamped to 1/20 s; target about 8 ms per frame at 120 Hz.
- Comments explain why, never what: doc comment ≤ 4 lines, inline ≤ 2, file header ≤ 6.
- E2E: each task uses its own `E2E_PORT` (Task N uses `46NN`, e.g. Task 8 uses 4608), never 4321. Before an e2e run, `rm -rf dist` and check nothing listens on port 8000 (`lsof -nP -iTCP:8000 -sTCP:LISTEN`); a local Docker API there and a stale `dist` hide CI-only failures. Worktrees without another wave's content build with `CONTENT_DIR=tests/fixtures/content`; the lead re-runs both real sets after each merge.
- Standard gate block (referred to as **Gates** in steps): from `web/`, `npm run check && npm test && E2E_PORT=<port> npm run e2e && CONTENT_SET=real E2E_PORT=<port+50> npx playwright test`, then for each set `CONTENT_SET=<set> npm run build && npm run budget && npm run lhci` (`CHROME_PATH` set as in CI if needed). Expected: 0 errors, all pass, both budget and lhci exit 0.
- Commit locally after each task: subject plus one tight paragraph. Never push, never merge. Never commit `.superpowers/` or `.handoff/`.

## Review Focus

1. A reader deep-links or reloads mid-story (`/#chicago`, or Back after visiting `/about`): the engine starts on that beat's formation (no morph-through from the name), the timeline marks that act `aria-current`, and the anchored heading stays in view after Lenis starts. (Task 8)
2. The engine chunk is slow or never arrives (offline after first paint): posters are hidden only while `html[data-gl="pending"]`, which falls back to `"off"` after 8 s, so the reader is never left with neither particles nor posters. (Task 8)
3. A keyboard user tabs through the timeline and into a far beat's links: focus is visible, Lenis does not fight the focus scroll, and the formation follows to that beat. (Task 8)
4. The tab is hidden for minutes, or the device sleeps, then returns: the first frame integrates at most 1/20 s, particles do not explode or scatter, and the quality level does not drop because of the gap. (Tasks 2, 11)
5. Resizing across 768px or rotating a phone mid-story: formation placement, beat tops and canvas size are recomputed once per resize (no layout reads in the frame loop), the formation sits on the correct side (desktop) or below/behind the dimmed text (phone), and nothing overflows. (Tasks 8, 11)
6. A beat's more-link points at a page the content set does not build (a `/work/<slug>` only the example set has, an `/about#id` the page no longer renders, a misspelt beat anchor): the build fails and names the act, beat and href instead of shipping a dead link; external `https://` links are not checked. (Tasks 1, 6, 12)
7. A contact detail leaks into the shipped output (an address in content, a `mailto:` in a component, an API error that echoes the recipient, the form's offline state "helpfully" showing an address): the output scan fails the build, API tests assert the recipient never appears in any response, and with the API down the form points to LinkedIn only. (Tasks 9, 22, 23)

---

## Story and formation ids (v1)

| Act id | Title · years | Beat id → formation (camera) | Dark pair |
| --- | --- | --- | --- |
| `hello` | Hello | `name` → `name`; `roots` → `roots` | `#ff7a59` `#8a6bff` |
| `msu` | Michigan State · 2014–2018 | `genome` → `helix`; `research` → `helix-unwind` | `#2ee6a8` `#3aa8ff` |
| `recruiting` | Recruiting software · 2017–2022 | `connecting` → `network`; `scale` → `network-web` | `#ffb547` `#5d6bff` |
| `creators` | Creator advertising · 2023–2025 | `content` → `mosaic`; `campaigns` → `mosaic-streams` | `#ff4f9a` `#ffa04a` |
| `now` | Now | `agents` → `agents`; one beat per `agents.yaml` stage, ids = stage ids → `agent-paths` (focus = stage number, 1…); `built` → `agent-paths` (no focus: every stage lit), more → `/agents`; `ask` → `agents` (`ask`), action `ask` | `#36e0ff` `#9c6bff` |
| `how-i-work` | How I work | one beat per `site.yaml` pillar, ids = pillar ids → `pillars` (focus = pillar number, 1…3), copy from the pillar | `#ff8fb0` `#5ce1a6` |
| `off-the-clock` | Off the clock | `games` → `games`; `snowboarding` → `snowboard`; `music` → `music` | `#b8f35a` `#ff6bd6` |
| `chicago` | Chicago | `lake` → `chicago`; `fountain` → `chicago` (`fountain`); `hello` → `chicago` (`skyline`), action `contact` (the contact form) | `#ffc46b` `#4a6cff` |

More-links (`more: { href, label }`, a quiet text link under the body): `msu` beats → `/about#education` and `/about#experience`; `recruiting` and `creators` beats → their case study `/work/<slug>` where the set has one (example: `self-serve-install`, `factory-briefing-agent`), else `/about#experience` (real has no case studies yet); `now`/`built` → `/agents`; others optional.

Light pairs: same hue, darkened in OKLCH until `c1` ≥ 4.5:1 and `c2` ≥ 3:1 against `#f5f3ee` (Task 1 computes and commits them). Story `accent: now` (other pages take that act's pair). Night palette (phase 3 egg, `setPalette("night")`): dark `#8fa8ff` `#3d2f99`, light `#2b3a8f` `#4b2a86`. Romanian flag tones (Task 14 tunes per theme): `#002b7f`, `#fcd116`, `#ce1126`.

Poster key per beat: `formation`, plus `--<camera>` and `--f<focus>` when set (e.g. `chicago--fountain`, `agent-paths--f3`); files `web/public/posters/<key>-<dark|light>.<avif|webp>`.

## File Structure

```
content/{example,real}/story.yaml          acts → beats (Tasks 1, 5)
content/example/resume.pdf                 one-page placeholder (Task 9); real/resume.pdf arrives from the owner
web/src/lib/story.ts                       flattenStory, beatAnchor, posterKey, pairStyle, contrast (pure, Task 1)
web/src/lib/theme.ts                       THEME ground and text colours (Task 1)
web/src/lib/content-dir.ts                 contentSetDir() shared by content.config and the resume integration (Task 1)
web/src/lib/about.ts                       ABOUT_SECTIONS: /about anchor ids more-links may target (Task 1; Task 12 renders them)
web/src/particles/ids.ts                   FORMATIONS table, FormationId (Task 1)
web/src/particles/types.ts                 Formation, FormationDef, View, Camera, BuildCtx, FrameInput (Task 2)
web/src/particles/{rand,writer,engine,shaders,gl,quality,warm-gl}.ts   ported engine (Task 2)
web/src/particles/modes/{travel,sequence,fall,pulse,fountain,spray}.ts one GLSL function per new mode (Task 2; refined by formation tasks)
web/src/particles/formations/placeholder.ts                             seeded fallback formation (Task 2)
web/src/particles/formations/{name,roots,helix,network,mosaic,agents,pillars,games,snowboard,music,chicago}.ts   stubs (Task 8), real (Tasks 14–18)
web/src/particles/data/*.bin               lazy formation data (Tasks 14, 17)
web/src/particles/{registry,build.worker,scroll,palette,director,input}.ts  runtime (Tasks 8, 11, 13)
web/src/particles/dev.ts, web/src/pages/dev/[tool].astro               dev page, built only with DEV_PAGES=1 (Task 2)
web/src/scenes/{boot,tier}.ts              kept phase 2 infrastructure (boot gains bootStory, tier gains slowWindow)
web/src/components/site/{Header,Footer}.astro                            shared shell (Task 3)
web/src/components/story/{Timeline,Act,Beat,Poster,AskInvite,SayHello}.astro   story HTML (Task 6)
web/src/components/contact/ContactForm.astro, web/src/contact/enhance.ts         contact form, progressive enhancement (Task 23)
web/scripts/{contact-scan-lib,check-contact}.mjs   build output scan for addresses and mailto: (Task 9)
api/app/{contact,mailer,ratelimit}.py, api/tests/test_contact.py                POST /api/contact (Task 22)
web/src/integrations/resume-pdf.ts         copies content/<set>/resume.pdf into dist (Task 9)
web/scripts/capture-posters.mjs            dev poster capture (Task 20)
web/public/posters/                        committed posters (Task 20)
```

## Order

Claims inside a wave are disjoint; the lead merges a wave's tasks one at a time and CI must pass after each.

- Wave 1: Tasks 1, 2, 3, 4, 22.
- Wave 2: Tasks 5, 6, 7.
- Wave 3: Tasks 8, 9, 10, 23.
- Wave 4: Tasks 11, 12. (Formations wait for the scroll fix.)
- Wave 5: Tasks 13, 14, 15, 16, 17.
- Wave 6: Tasks 18, 19.
- Wave 7: Tasks 20, 24.
- Wave 8: Task 21.

Tasks 22 (contact API) and 23 (contact form) are numbered after Task 21 so earlier numbers stay stable; they run in waves 1 and 3. Task 24 (the build showcase) runs in wave 7, after Task 19 has finished editing `schemas.ts` and the `site.yaml` files; the lead refreshes its real figures before Task 21.

## Shared Interfaces

```ts
// particles/ids.ts (Task 1)
export const FORMATIONS = {
  placeholder: {}, name: {}, roots: {}, helix: {}, "helix-unwind": {}, network: {}, "network-web": {},
  mosaic: {}, "mosaic-streams": {}, agents: { cameras: ["ask"] }, "agent-paths": { focus: 8 },
  pillars: { focus: 3 }, games: {}, snowboard: {}, music: {}, chicago: { cameras: ["fountain", "skyline"] },
} as const satisfies Record<string, { cameras?: readonly string[]; focus?: number }>;   // camera presets; max focus
export type FormationId = keyof typeof FORMATIONS;
export const FORMATION_IDS: FormationId[];

// content/schemas.ts (Task 1)
storySchema = { accent: id, acts: Act[] (min 1) }
Act  = { id, title: text, years?: text, colors: { dark: [hex, hex], light: [hex, hex] }, beats: Beat[] (min 1) }
Beat = { id, kicker: text, heading: text, body: text /* markdown */, formation: FormationId, camera?: id, focus?: int ≥ 1,
         action?: "ask" | "contact", more?: { href: string /* "/…", "#…" or "https://…" */, label: text } }
// superRefine: act ids unique; beat ids unique within an act; accent names an act; camera ∈ FORMATIONS[formation].cameras;
// focus ≤ FORMATIONS[formation].focus (no focus allowed when absent);
// c1 ≥ 4.5 and c2 ≥ 3 contrast against THEME[theme].ground.
export type Story, Act, Beat = z.infer<...>;

// lib/story.ts (Task 1), pure
export interface FlatBeat { act: Act; beat: Beat; actIndex: number; beatIndex: number; index: number; anchor: string; number: string }
export function flattenStory(story: Story): FlatBeat[];        // document order; number = actIndex padded to 2 ("00")
export function beatAnchor(act: Act, beat: Beat): string;      // first beat of an act → act.id; others → `${act.id}-${beat.id}`
export function posterKey(beat: Beat): string;                 // formation[--camera][--f<focus>]
export function buildKey(beat: Beat): string;                  // formation[--f<focus>]; a camera change never rebuilds
export function checkMoreLinks(story: Story, routes: { work: string[]; about: readonly string[] }): string[];
  // one message per unresolved internal href, "<act>/<beat>: <href> does not resolve": "/work/<slug>" ∉ work, "/about#<id>" ∉ about,
  // "#<anchor>" ∉ flattenStory anchors, any other path except "/", "/about", "/agents"; https:// links skipped
// lib/about.ts (Task 1)
export const ABOUT_SECTIONS = ["summary", "pillars", "experience", "work", "education", "skills", "projects", "archive", "activities", "interests", "contact"] as const;
export function pairStyle(colors: Act["colors"]): string;      // "--c1-dark:#…;--c2-dark:#…;--c1-light:#…;--c2-light:#…"
export function contrast(a: string, b: string): number;        // WCAG 2 ratio of two #rrggbb

// lib/theme.ts (Task 1)
export const THEME = { dark: { ground: "#08080c", text: "#ecebe6", muted: "#a3a29c" },
                       light: { ground: "#f5f3ee", text: "#16161c", muted: "#5c5b57" } } as const;

// particles/types.ts (Task 2)
export interface Formation { pos: Float32Array; aux: Float32Array }   // RGBA per point, spike packing
export interface View { w: number; h: number; spin: number; tilt: number; pitch: number; drag: boolean; swing: number }
export interface Camera { yaw: number; pitch: number; zoom: number; pan: [number, number, number] }
export interface BuildCtx { seed: number; data?: ArrayBuffer; font?: string; focus?: number }
export interface FormationDef { build(n: number, ctx: BuildCtx): Formation; view: View;
  cameras?: Record<string, Camera>; data?: string /* .bin URL */; thread?: "worker" | "main" }
export type Theme = "dark" | "light";
export type DispersionId = "flow" | "ripple" | "scatter" | "orbit";
export type PaletteId = "story" | "night";
// FrameInput = spike FrameInput + { beat: number /* 0..1 within beat */; dispersion: 0|1|2|3; alt: Float32Array /* 3×rgb */; pulse: number /* 0..1 */ }

// particles/writer.ts (Task 2): MODE = { STATIC 0, FLOW 1, DRAW 2, TILE 3, CURVE 4, ORBIT 5, SHIMMER 6,
//   TRAVEL 7, SEQUENCE 8, FALL 9, PULSE 10, FOUNTAIN 11, SPRAY 12 }; Writer, mulberry, gauss as in the spike.

// particles/engine.ts (Task 2)
export class Engine {
  constructor(canvas: HTMLCanvasElement, o: { size: 320 | 192; simulate: boolean; theme: Theme; preserve?: boolean });
  readonly simulated: boolean; readonly count: number; readonly renderer: string;
  setFormation(slot: number, f: Formation): void; setFraction(frac: number): void;
  resize(w: number, h: number, dpr: number): void; setTheme(t: Theme): void;
  frame(f: FrameInput): void; readState(): Float32Array /* dev and tests */; destroy(): void;
}
export function substeps(dt: number): { steps: number; h: number };   // MAX_STEP 1/110, MAX_SUBSTEPS 3, dt clamped 1/20

// particles/gl.ts (Task 2)
export function isSoftwareRenderer(renderer: string): boolean;   // /swiftshader|llvmpipe|softpipe|software|basic render/i
export function rendererString(gl: WebGL2RenderingContext): string;

// particles/quality.ts (Task 2)
export const LEVELS: { dpr: number; frac: number }[];   // [{2,1},{1.5,1},{1.25,0.75},{1,0.55},{1,0.4}]
export function startQuality(o: { software: boolean; saveData: boolean; cores: number; small: boolean; coarse: boolean }): { size: 320 | 192; level: number; maxDpr: number };
export function nextLevel(level: number, frameMs: number[], refreshMs: number): number;   // slowWindow(frameMs, max(1.3·refreshMs, 8.3)) → level+1, capped at 4; never up
// scenes/tier.ts keeps its window rule and gains: export function slowWindow(frameMs: number[], slowMs: number): boolean
// particles/warm-gl.ts: export function warmGl(): Promise<void>   (moved verbatim from scenes/signal-gl.ts)

// particles/registry.ts (Task 8)
export function loadFormation(id: FormationId): Promise<FormationDef>;   // unknown or failing module → placeholder
// particles/scroll.ts (Task 8), pure
export function beatProgress(y: number, tops: number[], vh: number): { index: number; t: number };   // t: morph toward index+1 over the last 0.95·vh before tops[index+1]
export function nearestBeat(p: { index: number; t: number }): number;   // index + round(t)
export function jumpDuration(distPx: number, vh: number): number;      // min(2.8, 1.1 + 0.12·dist/vh) s
// particles/director.ts (Task 8)
export interface ParticlesApi { setPalette(id: PaletteId): void; setDispersion(id: DispersionId): void; readonly level: number; destroy(): void }
export function startStory(root: HTMLElement): Promise<ParticlesApi>;   // also dispatches `particles:ready` on document with detail = api
// scenes/boot.ts (Task 8): export function bootStory(): void   (whenIdle, memoLoader kept)
// particles/input.ts (Task 13), pure
export function lockAxis(dx: number, dy: number, threshold?: number): "x" | "y" | null;   // threshold 6 px
```

DOM contract (Task 6 renders, Task 8 drives):

- `main#story[data-story]` holds `section.act#<act.id>[data-act][style=pairStyle]`, each with `article.beat[id=anchor][data-beat][data-formation][data-camera?]`, each with `.beat-copy` (kicker, `h2` heading, body, then `a.more` when the beat has `more`) and `figure.poster[data-poster-key]`; beats with focus carry `data-focus`. The first screen also holds a quiet `a.skip-story[href="/about"]` "Skip the story →". The story's first beat renders `site.name` as the page's only `h1` (stacked first and last name) with its own heading as the line below.
- `nav.timeline[aria-label="Story"]` with `ol > li > a.act-link[href="#<act.id>"]` and a nested `ol.ticks > li > a[href="#<anchor>"]` per beat; the mobile rail is a `button[popovertarget="story-sheet"]` and `div#story-sheet[popover]` listing the same links.
- `canvas#particles[aria-hidden="true"]` fixed full-viewport behind `main`; carries `data-level`, `data-sim="gpu"|"static"`, `data-theme`, `data-renderer="software"|"hardware"`, `data-beat` (nearest beat index), `data-camera`, `data-layout="desktop"|"mobile"` and `data-yaw` (Task 13), each written only on change; dispatches `frame` after each draw and `formation:load` (detail: id) after each formation upload.
- `html[data-gl]`: absent (JS off), `"pending"` (set by an inline head script when motion is allowed and `WebGL2RenderingContext` exists; posters hidden), `"on"` (engine drawing), `"off"` (failed, no WebGL2, lost context, reduced motion switched on). Posters show unless `data-gl` is `pending` or `on`. Poster boxes keep their size in every state (no CLS).

---

### Task 1: Story schema, formation ids and example story

**Files:**
- Create: `web/src/particles/ids.ts`, `web/src/lib/story.ts`, `web/src/lib/theme.ts`, `web/src/lib/content-dir.ts`, `web/src/lib/about.ts`, `content/example/story.yaml`, `web/tests/fixtures/content/example/story.yaml` (12 acts), `web/tests/fixtures/content/real/story.yaml` (2 acts), `web/tests/unit/story.test.ts`
- Modify: `web/src/content/schemas.ts` (story schemas; `siteSchema` gains `origin: text.optional()`), `web/src/content.config.ts` (story collection; use `contentSetDir()`), `web/tests/unit/schemas.test.ts`

**Interfaces:**
- Consumes: none.
- Produces: everything under `ids.ts`, `schemas.ts`, `lib/story.ts`, `lib/theme.ts`, `lib/about.ts` in Shared Interfaces; `contentSetDir(): string` (absolute `…/<set>` honouring `CONTENT_DIR` and `CONTENT_SET`, throwing on an unknown set as today). The `story` collection uses `glob({ pattern: "story.yaml" })`, so a set without one yields an empty collection instead of failing the build (keeps `real` green until Task 5).

- [ ] **Step 1: Write failing tests** in `story.test.ts` (load YAML with `yaml.parse`, validate with `storySchema`):

```ts
it("accepts the example story", () => expect(storySchema.safeParse(load("content/example/story.yaml")).success).toBe(true));
it("accepts a 12-act fixture with a 6-beat act", () => {
  const s = storySchema.parse(load("web/tests/fixtures/content/example/story.yaml"));
  expect(s.acts).toHaveLength(12);
  expect(Math.max(...s.acts.map((a) => a.beats.length))).toBe(6);
  expect(flattenStory(s)).toHaveLength(s.acts.reduce((n, a) => n + a.beats.length, 0));
});
it("rejects an unknown formation id", ...);          // formation: "teapot" → error path [acts,0,beats,0,formation]
it("rejects a camera the formation does not offer", ...);   // helix + camera fountain
it("rejects duplicate act ids and an accent that names no act", ...);
it("rejects a light c1 below 4.5:1 on the light ground", ...);   // #ffb547 as light c1
it("numbers acts from 00 and anchors the first beat on the act id", () => {
  const f = flattenStory(storySchema.parse(load("content/example/story.yaml")));
  expect(f[0]).toMatchObject({ number: "00", anchor: "hello" });
  expect(f[1].anchor).toBe("hello-roots");
});
it("keys posters by formation, camera and focus", () => {
  expect(posterKey({ formation: "chicago", camera: "fountain" } as Beat)).toBe("chicago--fountain");
  expect(posterKey({ formation: "agent-paths", focus: 3 } as Beat)).toBe("agent-paths--f3");
});
it("rejects focus on a formation without it and focus past its max", ...);   // helix focus 1; pillars focus 4
it("accepts a more-link and rejects an empty label", ...);
it("flags more-links that do not resolve", () => {
  expect(checkMoreLinks(fixture, { work: ["first-case-study", "second-case-study"], about: ABOUT_SECTIONS })).toEqual([]);
  expect(checkMoreLinks(withMore("/work/nope"), { work: [], about: ABOUT_SECTIONS })).toEqual(["act-01/b1: /work/nope does not resolve"]);
  expect(checkMoreLinks(withMore("/about#nope"), routes)).toHaveLength(1);
  expect(checkMoreLinks(withMore("#act-99"), routes)).toHaveLength(1);
  expect(checkMoreLinks(withMore("https://example.com"), routes)).toEqual([]);
});
it("computes WCAG contrast", () => expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 1));
it("example story uses the v1 structure", ...);   // act ids and beat formation/camera/focus/more exactly as the table in this plan
it.each(["example", "real"])("the %s now act walks every stage and how-i-work every pillar", ...);   // stage beat ids === agents.yaml stage ids with focus 1…n; how-i-work beat ids === site.yaml pillar ids with focus 1…n (real: skipped until Task 5 adds its story)
```

Add to `schemas.test.ts`: `origin` is optional and must be non-empty when present.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/story.test.ts tests/unit/schemas.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the schema, `ids.ts`, `lib/story.ts`, `lib/theme.ts`, `lib/content-dir.ts` and the collection. Example story: the v1 table exactly, placeholder copy for every beat (kicker, heading, one or two body sentences, no real employer names), dark pairs from the table, light pairs computed per the rule above. Example more-links per the table; example `now` stage beats condensed from `content/example/agents.yaml`, `how-i-work` beats from the example pillars. Fixture example: 12 acts (`act-01`…`act-12`), `act-05` with 6 beats, others 1–2, formations cycling through `FORMATION_IDS` (with focus where allowed), valid colours, and more-links of every kind, all resolving against the fixture set: `/work/first-case-study`, `/about#experience`, `/agents`, `#act-03` and one `https://` link. Fixture real: 2 acts, `accent` on the second.
- [ ] **Step 4:** Run the Step 2 command, then `npm run check` and `CONTENT_SET=real npm run build && CONTENT_DIR=tests/fixtures/content npm run build`. Expected: all pass; both builds succeed (real has no story yet and still builds).
- [ ] **Step 5:** Commit: `Add the story schema, formation ids and the example story`.

### Task 2: Port the particle engine

**Files:**
- Create: `web/src/particles/{types,rand,writer,engine,shaders,gl,quality,warm-gl,dev}.ts`, `web/src/particles/modes/{travel,sequence,fall,pulse,fountain,spray}.ts`, `web/src/particles/formations/placeholder.ts`, `web/src/pages/dev/[tool].astro`, `web/tests/unit/{engine,writer,quality,gl}.test.ts`, `web/tests/unit/helpers/formation.ts`, `web/tests/e2e/engine.spec.ts`
- Modify: `web/src/scenes/tier.ts` (extract `slowWindow`; behaviour unchanged), `web/tests/unit/tier.test.ts`, `web/src/scenes/signal-gl.ts` (`export { warmGl } from "../particles/warm-gl"` replaces its body of `warmGl`), `web/tests/unit/warm-gl.test.ts` (import path), `web/playwright.config.ts` (`DEV_PAGES: "1"` in webServer env)

**Interfaces:**
- Consumes: spike `engine.ts`, `shaders.ts`, `formations.ts` (`Writer`, `mulberry`, `gauss`).
- Produces: `types.ts`, `writer.ts`, `engine.ts`, `gl.ts`, `quality.ts`, `warm-gl.ts` per Shared Interfaces; `placeholder: FormationDef` (seeded sphere shell plus 10% dust, `view { w: 6, h: 6, spin: 0.12, tilt: 0, pitch: 0, drag: true, swing: 0 }`); mode modules each export one GLSL function `vec3 mode<Name>(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright)` that `shaders.ts` concatenates and dispatches by mode number; new uniforms `uBeat`, `uPulse`, `uAlt[3]`, `uDispersion`; `expectWellFormed(def: FormationDef, n: number)` test helper (fills exactly `n` points, all finite, within 1.5× `view`, identical on a second build with the same seed). Dev page `/dev/particles?f=<id>&camera=<c>&theme=<t>&still=1&clock=fixed&size=<n>` built only when `DEV_PAGES=1` (`getStaticPaths` returns `[]` otherwise), `noindex`.

- [ ] **Step 1: Write failing unit tests**:

```ts
// engine.test.ts
it.each([[1 / 240, 1, 1 / 240], [1 / 120, 1, 1 / 120], [1 / 60, 2, 1 / 120], [1 / 20, 3, 1 / 60]])
  ("splits dt %f into %i steps of %f", (dt, steps, h) => expect(substeps(dt)).toEqual({ steps, h: expect.closeTo(h, 6) }));
it("clamps a long gap to 1/20 s", () => expect(substeps(30)).toEqual({ steps: 3, h: expect.closeTo(1 / 60, 6) }));
// writer.test.ts
it("mulberry is deterministic per seed", ...);
it("packs hue and brightness like the spike", ...);   // put(…, hue 0.25, bright 1) → pos.w === 15.25
it("placeholder is well formed", () => expectWellFormed(placeholder, 4096));
// gl.test.ts
it.each(["Google SwiftShader", "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))", "llvmpipe (LLVM 15.0.7, 256 bits)", "Microsoft Basic Render Driver"])("%s is software", (r) => expect(isSoftwareRenderer(r)).toBe(true));
it.each(["ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", "Adreno (TM) 740"])("%s is hardware", (r) => expect(isSoftwareRenderer(r)).toBe(false));
// quality.test.ts
it("starts software GL at the lowest level", () => expect(startQuality({ software: true, saveData: false, cores: 8, small: false, coarse: false })).toEqual({ size: 192, level: 4, maxDpr: 1 }));
it("starts desktops at 320² and phones at 192²", ...);   // desktop {320, 0, 2}; small or coarse {192, 0, 1.75}; saveData or cores ≤ 2 {192, 4, 1}
it("steps down one level on a slow window and never up", ...);   // 60 × 25 ms at refresh 16.7 → +1; 60 × 8 ms at refresh 8.3 → same; level 4 stays 4
it("ignores a single long gap", ...);   // [5000, then 10 × 8 ms] → same level (window not full, gap excluded by the 1 s span)
```

`tier.test.ts` adds `it("slowWindow needs 60 frames or 1 s", ...)` and keeps every existing case passing unchanged.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/engine.test.ts tests/unit/writer.test.ts tests/unit/gl.test.ts tests/unit/quality.test.ts tests/unit/tier.test.ts tests/unit/warm-gl.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the port. Keep the spike's packing, springs, curl turbulence, intro and colour model; take blend and clear colour from `setTheme` (dark: `blendFunc(ONE, ONE)`; light: `blendFunc(SRC_ALPHA, ONE_MINUS_SRC_ALPHA)` with the point colour used as ink on the light ground). `uDispersion`: 0 flow (spike curl), 1 ripple field (concentric waves from the formation centre), 2 scatter (weak springs plus noise wander), 3 orbit (swirl about the formation's y axis); every mode stays bounded and returns to the formation when switched back. New modes, first versions, each in its own file: TRAVEL (target slides from `t.xyz` to `x.xyz` along a raised arc as `uBeat` passes `u`; colour mixes from `uAlt[k]` to the pair as it lands), SEQUENCE (brightness pulses along a path in order of `u`, cycling every 4 s), FALL (point drops from `t.xyz` by `x.y` then loops), PULSE (y scales by a per-bar level from `uPulse` and `u`), FOUNTAIN (parabolic water loop from `t.xyz` with launch velocity `x.xyz`), SPRAY (burst along `x.xyz` decaying over 1.5 s, looping). `context lost` → `destroy` and throw on next call. `preserve` sets `preserveDrawingBuffer` (dev page only). Dev page script `dev.ts` renders `placeholder` (or `?f=modes`, a grid demo of all 13 modes) with the fixed clock option stepping 1/120 s per frame.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Write `engine.spec.ts`** (dev page):

```ts
test("draws the placeholder on GPU sim", ...);   // canvas data-sim "gpu", a `frame` event fires, a centre pixel differs from the ground
test("software GL starts at the lowest level", ...);   // addInitScript overrides getParameter to return "Google SwiftShader" for RENDERER and UNMASKED_RENDERER_WEBGL → data-level "4", data-renderer "software"
test("no float render targets falls back to the static renderer", ...);   // getExtension("EXT_color_buffer_float") → null: data-sim "static", still draws
test("no WebGL2 reports the failure without throwing to the console", ...);   // getContext("webgl2") → null: html data-gl "off", no pageerror
test("light theme draws dark ink on the light ground", ...);   // colorScheme light: data-theme "light"; formation pixels darker than #f5f3ee
```

- [ ] **Step 6:** Run `E2E_PORT=4602 npx playwright test tests/e2e/engine.spec.ts` and **Gates** with ports 4602/4652. Expected: all pass; budgets unchanged (nothing imports the engine yet).
- [ ] **Step 7:** Commit: `Port the particle engine with quality levels and a dev page`.

### Task 3: Theme tokens and the shared shell

**Files:**
- Create: `web/src/components/site/Header.astro`, `web/src/components/site/Footer.astro`, `web/tests/unit/theme.test.ts`
- Modify: `web/src/styles/global.css` (new tokens; keep the industrial `--color-*` tokens until Task 19), `web/src/layouts/Base.astro`, `web/tests/e2e/layout.spec.ts`, `web/tests/e2e/footer.spec.ts`
- Delete: `web/src/components/AndonLight.astro`, `web/src/components/Nameplate.astro`, `web/src/lib/andon.ts`, `web/tests/unit/andon.test.ts`, `web/tests/unit/nameplate.test.ts`, `web/tests/e2e/andon.spec.ts`

**Interfaces:**
- Consumes: `THEME` (Task 1).
- Produces: CSS custom properties `--ground`, `--text`, `--muted`, `--c1`, `--c2` (default to the `now` dark/light pair until Task 6 sets the story accent), `--c1-dark`/`--c2-dark`/`--c1-light`/`--c2-light` resolved to `--c1`/`--c2` by `prefers-color-scheme`; `Header` (name link plus nav Work/Agents/About/Resume as today and Contact → `/about#contact`, always shown), `Footer` (a Contact link to `/about#contact`, GitHub and LinkedIn from `site.contact`; never the email, no nameplate). Task 9 makes Resume conditional on the PDF. Archivo stays the only font.

- [ ] **Step 1: Write failing tests.** `theme.test.ts`: `global.css` declares `--ground` with `THEME.dark.ground` under `prefers-color-scheme: dark` and `THEME.light.ground` otherwise, and the same for `--text` and `--muted`. `layout.spec.ts`: replace the aluminum/gun-metal test with `test("light paints #f5f3ee and dark paints #08080c", …)`; drop the andon test; add `test("header and footer use the shared shell on every route", …)` (one `header.site-header` whose nav has Contact → `/about#contact`, one `footer.site-footer` with Contact, GitHub and LinkedIn links and no `mailto:`). `footer.spec.ts` drops the Email link assertion. `footer.spec.ts`: drop nameplate, rivet and plate tests; keep "footer links resolve".
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/theme.test.ts && E2E_PORT=4603 npx playwright test tests/e2e/layout.spec.ts tests/e2e/footer.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** tokens, `Header`, `Footer`, and swap them into `Base.astro`. Keep focus outlines visible in `--c1`. Body text stays neutral.
- [ ] **Step 4:** Run the Step 2 command, then **Gates** with ports 4603/4653. Expected: all pass, axe clean in both themes.
- [ ] **Step 5:** Commit: `Re-skin the shared shell and drop the andon light and nameplate`.

### Task 4: Route gates for the showpiece

**Files:**
- Modify: `web/scripts/budget-lib.mjs`, `web/scripts/check-budget.mjs`, `web/lighthouserc.cjs`, `web/tests/unit/budget.test.ts`, `web/tests/unit/lighthouserc.test.ts`

**Interfaces:**
- Consumes: `htmlRoutes`, `reachableChunks`, `perfLevel` (default `"error"`).
- Produces: `formationDataBytes(dist: string): number` (gzip bytes of every `dist/_astro/**/*.bin`); `check-budget.mjs` prints `formation data 0.0 KB gzip` and fails at `error` over `FORMATION_KB` (default 150); `reachableChunks` also follows `new URL("x.js", import.meta.url)` (worker chunks); routes under `/dev/` are skipped by budget and lhci; lhci uses `assertMatrix`: home (`^http://localhost/index\.html$`) performance `minScore 0.90`, all other URLs `0.95`; accessibility and best-practices `0.95`, CLS `0.02`, LCP `1500` on every URL, all at `error`.

- [ ] **Step 1: Write failing tests**:

```ts
it("counts worker chunks", () => {
  const files = { "/_astro/a.js": 'new Worker(new URL("./w.js",import.meta.url),{type:"module"})', "/_astro/w.js": "" };
  expect(reachableChunks(["/_astro/a.js"], (p) => files[p]).sort()).toEqual(["/_astro/a.js", "/_astro/w.js"]);
});
it("sums gzip of formation data", ...);   // temp dir with _astro/x.bin of 10 000 zero bytes → a small positive number below 10 000
it("skips dev routes", ...);              // budgetRoutes(["/", "/dev/particles/"]) → ["/"]
// lighthouserc.test.ts
it("holds / to 0.90 and every other route to 0.95", () => {
  const m = load().ci.assert.assertMatrix;
  expect(m.find((e) => new RegExp(e.matchingUrlPattern).test("http://localhost/index.html")).assertions["categories:performance"]).toEqual(["error", { minScore: 0.9 }]);
  expect(m.find((e) => new RegExp(e.matchingUrlPattern).test("http://localhost/about/index.html")).assertions["categories:performance"]).toEqual(["error", { minScore: 0.95 }]);
});
it("each URL matches exactly one matrix entry", ...);
it("keeps accessibility, best-practices, CLS and LCP blocking everywhere", ...);
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/budget.test.ts tests/unit/lighthouserc.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `budgetRoutes`, the worker pattern, `formationDataBytes`, the matrix; keep `PERF_GATES=warn` working for local runs only.
- [ ] **Step 4:** Run the Step 2 command, then for both sets `npm run build && npm run budget && npm run lhci`. Expected: pass; budget prints the formation data line at 0.0 KB.
- [ ] **Step 5:** Commit: `Give / its own Lighthouse floor and budget formation data`.

### Task 5: Real story copy (owner review)

**Files:**
- Create: `content/real/story.yaml`
- Modify: `content/real/site.yaml` (add `origin`; replace `interests`)

**Interfaces:**
- Consumes: `storySchema`, `checkMoreLinks` (Task 1), `content/real/{site,experience,agents}.yaml`.
- Produces: real copy for every v1 beat, structure exactly as the v1 table: one `now` beat per `content/real/agents.yaml` stage (focus 1…n, copy condensed from that stage), the `built` beat with more → `/agents`, one `how-i-work` beat per real pillar (copy from the pillar), and career more-links to `/about#education` or `/about#experience` (real has no case studies).

- [ ] **Step 1:** Draft from `site.yaml`, `experience.yaml` and `agents.yaml` only, plus the owner facts: moved from Romania to Michigan at age 2; loves videogames, snowboarding and music. Rules: sentence case; headings 2–6 words; body 1–3 short sentences; kicker `"<Act title> · <years>"` style as in the spike; employer names only Yello, Hunt Club, Popular Pays by Lightricks, Matrix, Michigan State, Spartan Hackers, and only for the act they belong to; the `now` act names no employer and states nothing beyond `site.yaml`'s tagline and pillars; no numbers that `content/real` does not already state; the `ask` beat is one line; the `chicago`/`hello` beat invites contact. `origin`: one sentence for `/about` on Romania and Michigan. `interests` becomes `[Videogames, Snowboarding, Music (piano), Hockey]` (owner). Colours: copy the example pairs.
- [ ] **Step 2:** Run `cd web && CONTENT_SET=real npm run build && npm test -- tests/unit/story.test.ts`. Expected: build succeeds; the story tests pass, including the stage and pillar coverage case for `real`; no more-link points at `/work/`. Then run the lead's banned-terms grep on the two files.
- [ ] **Step 3:** Commit: `Draft the real story copy for owner review`. Body: list every beat heading and say the copy awaits the owner's read, like `ask.yaml`. Report the full copy to the lead, flagged **owner review**.

### Task 6: Static story home and retirement of the scene motion

**Files:**
- Create: `web/src/components/story/{Timeline,Act,Beat,Poster,AskInvite,SayHello}.astro`, `web/tests/e2e/story.spec.ts`
- Modify: `web/src/pages/index.astro` (rewrite), `web/src/layouts/Base.astro` (story accent pair on `<html>`; `<slot name="head" />`; remove the boot `<script>`), `web/src/scenes/boot.ts` (keep `whenIdle` and `memoLoader` only), `web/src/scenes/tier.ts` (drop `TIERS`, `pickTier`, `Tier`, `stepDown`; keep `WINDOW` and `slowWindow`), `web/scripts/budget-lib.mjs` (drop `mountedScenes`, `pruneEntry`, `dropLazy`, `SCENES`; `routeChunks` = `reachableChunks`), `web/package.json` + lock (remove `gsap`), `web/tests/unit/{boot,tier,budget}.test.ts`, `web/tests/e2e/{static,perf,transitions,sets}.spec.ts`, `web/tests/e2e/helpers/motion.ts` (keep `jsResources`, `scrollThrough`, `layoutShift`), `deploy/smoke.sh` (home marker `id="story"`), `.github/workflows/ci.yml` (fixture story step)
- Delete: `web/src/scenes/{harness,triggers,smooth,types,signal,signal-gl,state,career,agents,work,title,thread}.ts`, `web/src/lib/{thread,path-point}.ts`, `web/tests/unit/{triggers,scene-state,scene-career,scene-agents,thread,path-point}.test.ts` (`warm-gl.test.ts` stays; Task 2 pointed it at `particles/warm-gl`), `web/tests/e2e/{home,motion,perf-motion,scene-hero,scene-state,scene-career,scene-agents,scene-work,scene-thread,scene-title,scene-failure}.spec.ts`

**Interfaces:**
- Consumes: `story` collection, `flattenStory`, `beatAnchor`, `posterKey`, `pairStyle`, `checkMoreLinks`, `ABOUT_SECTIONS` (Task 1); shell (Task 3); `renderMarkdown`.
- Produces: the DOM contract above with no JS. `Poster` renders a `<picture>` (dark sources under `media="(prefers-color-scheme: dark)"`, AVIF then WebP, `loading="lazy"` except the first beat, explicit `width`/`height`, `alt=""`) when `web/public/posters/<key>-{dark,light}.{avif,webp}` all exist at build time, else an empty sized box with `data-poster="missing"`. `AskInvite`: one line, a button-styled link to `/agents`, and `<p class="api-status" hidden>`. `SayHello` (action `contact`): a "Send me a message" link to `/about#contact` plus GitHub and LinkedIn; never an address (Task 23 puts the form here). `Beat` renders `more` as a quiet `a.more` under the body. `index.astro` calls `checkMoreLinks(story, { work: <work collection ids>, about: ABOUT_SECTIONS })` at build time and throws with every message joined, so an unresolved link fails the build. The first screen carries `a.skip-story` "Skip the story →" to `/about`. Phones (< 768px): formation slot below the copy, rail plus popover sheet; desktop: timeline fixed left, copy left, formation slot right. `/agents` and work pages keep their phase 1 still frames (leftover `data-animate` attributes are inert). The old home sections (pillars, career, agents compact, features, ask) leave `/`; Tasks 7 and 12 rehome them. The stacked name uses Archivo's `wdth` and `wght` axes. With no story entry (a set without `story.yaml`) the home renders the name `h1` and the shell, and `Base` keeps the CSS default pair.

- [ ] **Step 1: Write failing `story.spec.ts`** (all `@both` unless noted; read `story.yaml` from the active `CONTENT_DIR`/`CONTENT_SET` like `static.spec.ts`):

```ts
test("renders every act and beat from content, in order", ...);   // section.act ids === act ids; article.beat ids === flattenStory anchors; each beat has kicker, heading, body text
test("the name is the only h1 and the LCP candidate", ...);       // one h1, text === site.name
test("timeline lists every act and beat as plain anchors", ...); // a.act-link hrefs === #act ids; ticks === #anchors; works with javaScriptEnabled false: clicking the last act lands its section in view
test("timeline scrolls itself when acts overflow the viewport", ...);   // 1440×600 with the 12-act fixture: nav list scrollHeight > clientHeight, page does not overflow
test("phones get a rail and a sheet listing the acts", ...);      // w375: rail visible, desktop list hidden; clicking the rail opens #story-sheet with every act link; without JS too (popover)
test("each act carries its colour pair", ...);                    // computed --c1 on section#msu equals the theme's c1 in dark and in light
test("every beat has a poster slot that keeps its box", ...);    // figure.poster count === beat count; each has nonzero height
test("the ask beat invites to /agents and the contact beat offers a way to write without an address", ...);   // no mailto: and no "@" text in the beat
test("beats with a more-link render it under the body and it resolves", ...);   // each beat with `more` has one a.more with its href and label; each internal href answers 200 (anchors: the target id exists)
test("the first screen offers Skip the story to /about", ...);   // a.skip-story visible above the fold at w375 and w1440, href "/about", works with JS off
test("works with 12 acts and a 6-beat act", ...);                 // run only when the fixture is active (skip otherwise): 12 section.act, one with 6 article.beat
```

Update `static.spec.ts`: `copyFor("/")` returns every beat heading and kicker; drop `motionPieces`, the hero-name 125% test, "starts no harness", "runs no animation" and the `/print/resume` axe test; keep JS-off copy, axe in both schemes and overflow for every route; add "`/` loads no script with JS off and no engine chunk under reduced motion" via `jsResources`. `perf.spec.ts`: LCP element is `h1` on `/`; drop the motion CLS tests; keep a CLS ≤ 0.02 check on `/` while `scrollThrough` runs. `transitions.spec.ts`: drop the home feature-to-page tests (Task 12 re-adds them from `/about`); keep uniqueness and the runtime tests on a work page. `sets.spec.ts`: home has no `#work` or `#ask`.

- [ ] **Step 2:** Run `cd web && E2E_PORT=4606 npx playwright test tests/e2e/story.spec.ts tests/e2e/static.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the components and page; delete the retired files; strip GSAP. `boot.test.ts` keeps the `whenIdle` and `memoLoader` cases; `budget.test.ts` drops the scene cross-check. CI: after the real-set e2e step add `- run: npx playwright test tests/e2e/story.spec.ts` with `env: { CONTENT_DIR: tests/fixtures/content, E2E_PORT: "4323" }`.
- [ ] **Step 4:** Run `CONTENT_DIR=tests/fixtures/content E2E_PORT=4606 npx playwright test tests/e2e/story.spec.ts`, then **Gates** with ports 4606/4656. Expected: all pass; `/` total JS ≈ 0 KB; `git grep -n "gsap" web/src web/package.json` returns nothing; run `actionlint` if available.
- [ ] **Step 5:** Commit: `Render the story as static HTML and retire the GSAP scene system`.

### Task 7: Re-skin /agents and 404

**Files:**
- Create: `web/src/components/agents/AgentGraphStatic.astro`
- Modify: `web/src/pages/agents.astro`, `web/src/pages/404.astro`, `web/tests/e2e/agents.spec.ts`, `web/tests/e2e/notfound.spec.ts`

**Interfaces:**
- Consumes: `agents` and `ask` collections, `sortAsk`, `agentGraph` from `lib/graph.ts` (geometry only), tokens (Task 3).
- Produces: `/agents` keeping its full content in this order: intro, guardrail, stages, a static SVG graph in the accent pair (`aria-hidden`, optional CSS-only motion gated on `prefers-reduced-motion: no-preference`, no JS), and the ask Q&A `<details>` list moved from the old home (`#ask`, shown only when `ask` is non-empty). 404 keeps "This page went off-piste." and the home link, in the new palette with a small static SVG emblem; no `lib/signal` import.

- [ ] **Step 1: Write failing tests.** `agents.spec.ts`: "keeps the intro, guardrail, stages and ask Q&A in order", "graph is a static SVG in the accent colours" (no `canvas`, no `[data-animate]`, stroke uses `var(--c1)` or `var(--c2)`), "lists every stage title and body", "shows the suggested questions when the set has any", "loads no JavaScript" (`jsResources` empty). `notfound.spec.ts`: drop the trace test; keep 404 status, `noindex`, "off-piste" text, overflow and axe in both schemes; add "uses the new ground colour".
- [ ] **Step 2:** Run `cd web && E2E_PORT=4607 npx playwright test tests/e2e/agents.spec.ts tests/e2e/notfound.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the Step 2 command, then **Gates** with ports 4607/4657.
- [ ] **Step 5:** Commit: `Re-skin /agents and the 404 page in the particle palette`.

### Task 8: The story director

**Files:**
- Create: `web/src/particles/{registry,build.worker,scroll,palette,director}.ts`, `web/src/particles/formations/{name,roots,helix,network,mosaic,agents,pillars,games,snowboard,music,chicago}.ts` (stubs: `export const formations: Partial<Record<FormationId, FormationDef>> = {}`), `web/tests/unit/{scroll,registry,palette}.test.ts`, `web/tests/e2e/director.spec.ts`
- Modify: `web/src/scenes/boot.ts` (add `bootStory`), `web/tests/unit/boot.test.ts`, `web/src/pages/index.astro` (head inline script via `slot="head"`; one `<script>` calling `bootStory()`), `web/src/components/story/Poster.astro` (hide rule only), `web/src/particles/dev.ts` (render any id through the registry)

**Interfaces:**
- Consumes: Engine, quality, `warmGl`, `isSoftwareRenderer` (Task 2); DOM contract (Task 6); `getStatus` from `lib/api.ts`.
- Produces: `registry.ts`, `scroll.ts`, `director.ts`, `bootStory` per Shared Interfaces; `palette.ts`: `pairsFor(theme: Theme, id: PaletteId, actColors: Act["colors"][]): Float32Array[][]` (night replaces every act pair). Formation modules each export `formations: Partial<Record<FormationId, FormationDef>>`; the registry maps every `FormationId` to its module's entry and falls back to `placeholder`. Builds run in `build.worker.ts` (module worker, transferables) unless `thread: "main"`; `.bin` data is fetched on the main thread and transferred. Targets are built and cached per `buildKey` (focus goes in `BuildCtx.focus`; a camera change never rebuilds). At most one formation upload per frame; at most 6 formation slots (LRU). Formations for the current act and the next are kept built ahead of the reader.

- [ ] **Step 1: Write failing unit tests**:

```ts
// scroll.test.ts — tops for every beat of the 12-act fixture at 900px each, vh 900
it("is at beat 0, t 0 at the top", () => expect(beatProgress(0, tops, 900)).toEqual({ index: 0, t: 0 }));
it("morphs over the last 0.95 vh before the next beat", () => {
  expect(beatProgress(900 - 855, tops, 900)).toEqual({ index: 0, t: 0 });
  expect(beatProgress(900 - 427.5, tops, 900).t).toBeCloseTo(0.5);
});
it("handles any beat count, including the last beat", ...);   // y past the last top → { index: last, t: 0 }
it("rounds to the nearest beat", ...);
it("caps jump duration at 2.8 s", () => expect(jumpDuration(100 * 900, 900)).toBe(2.8));
// registry.test.ts
it("maps every FormationId to a loader", ...);
it("falls back to placeholder for a stubbed or throwing module", ...);
// palette.test.ts
it("night replaces every pair and story keeps the act pairs", ...);
// boot.test.ts
it("bootStory loads nothing under reduced motion and marks data-gl off without WebGL2", ...);
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/scroll.test.ts tests/unit/registry.test.ts tests/unit/palette.test.ts tests/unit/boot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Head inline script: sets `data-gl="pending"` when `prefers-reduced-motion` is not `reduce` and `WebGL2RenderingContext` exists. `bootStory`: on idle, if reduced motion → `data-gl` removed and a one-shot listener starts the story when it stops matching; else `warmGl()` then `import("../particles/director")`; any rejection, or no `particles:ready` within 8 s → `data-gl="off"`. Director: port the spike `main.ts` loop (layout on resize only; Lenis `autoRaf: false` driven first in the one rAF loop; spike placement regions with the < 768px region below/behind the copy at reduced brightness; per-act colour pairs; camera presets eased with `damp`), wire `beatProgress` to the morph and `uBeat`; idle-rotation per `view`; quality: `startQuality` from the renderer string, `nextLevel` every 500 ms, never up; theme: `matchMedia("(prefers-color-scheme: dark)")` change → `engine.setTheme` and new pairs, no new context; timeline: `aria-current="step"` on the active act link and beat tick, written only on change, the nav's own `scrollTop` adjusted to keep the current act in view (never `scrollIntoView`), anchor clicks → Lenis `scrollTo` with `jumpDuration` and the spike's `easeInOutExpo`; `focusin` inside a beat → instant scroll so focus stays visible; `visibilitychange` resets the frame clock; reduced motion switched on → `destroy`, `data-gl="off"`; `webglcontextlost` or any thrown error → same, posters show; the name beat's `h1` stays in the DOM and fades to `opacity: 0` only after the name formation has formed; ask beat: `getStatus()` → "available" or "offline" in `.api-status`. `setPalette` and `setDispersion` change uniforms only; no key listener (phase 3). The canvas gets no `view-transition-name`, so it fades out with the page.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass.
- [ ] **Step 5: Write `director.spec.ts`**:

```ts
test("starts after first paint and reports on", ...);   // h1 painted before any engine chunk loads; html data-gl "on" within 10 s; canvas data-level set
test("scrolling to a beat morphs to its formation and marks the timeline", ...);   // after scroll to #msu: a.act-link[href="#msu"] aria-current "step"; canvas data-beat equals the #msu beat index
test("a timeline jump is a smooth Lenis scroll that lands on the target", ...);   // click last act link: scrollY changes over > 500 ms, ends with the section top within 2px of 0
test("a deep link starts on that beat", ...);   // goto /#chicago: canvas data-beat equals the chicago first-beat index on the first frame; aria-current on #chicago link
test("posters stay hidden while pending and show when the engine fails", ...);   // route **/director*.js abort: data-gl "off", every poster box visible, no pageerror
test("a stalled engine gives up after 8 s", ...);   // route director chunk never fulfils: data-gl "off" by 9 s
test("reduced motion loads no engine and shows posters", ...);   // reducedMotion reduce: no director or engine chunk in jsResources, no canvas drawing, data-gl absent
test("switching reduced motion on mid-session stops the engine", ...);
test("theme changes apply live without a new context", ...);   // emulateMedia colorScheme flip: canvas data-theme flips, particles:ready fired once
test("keyboard focus in a far beat stays visible", ...);   // Tab into the last beat's links: focused element within the viewport within 1 s
test("resizing across 768 moves the formation and keeps the copy readable", ...);   // 1440 → 767 → 1024: no horizontal overflow; data-layout "mobile" then "desktop"
test("the ask beat shows the API status", ...);   // stubStatus → "available"; route /api/status abort → "offline"
test("setPalette and setDispersion change the frame without reloading", ...);   // await particles:ready api; setDispersion("scatter") then ("flow"); setPalette("night"); no pageerror
```

- [ ] **Step 6:** Run `E2E_PORT=4608 npx playwright test tests/e2e/director.spec.ts tests/e2e/story.spec.ts`, then **Gates** with ports 4608/4658. Expected: all pass; `/` initial ≤ 5 KB, total ≤ 90 KB, lhci `/` performance ≥ 0.90; report all three numbers.
- [ ] **Step 7:** Commit: `Drive the particle story from scroll with a lazy director`.

### Task 9: Resume as a static PDF, and no contact details in the output

**Files:**
- Create: `web/src/integrations/resume-pdf.ts`, `web/src/lib/experience.ts` (moved `groupByCompany`), `web/tests/unit/experience.test.ts` (moved cases), `web/tests/unit/resume-pdf.test.ts`, `content/example/resume.pdf`, `web/tests/fixtures/content/example/resume.pdf`, `web/scripts/contact-scan-lib.mjs`, `web/scripts/check-contact.mjs`, `web/tests/unit/contact-scan.test.ts`
- Modify: `web/astro.config.ts` (integration), `web/package.json` + lock (`build` is `astro build && node scripts/check-contact.mjs`; remove `pdf-lib`), `web/scripts/check-budget.mjs` (runs the scan too), `web/src/content/schemas.ts` (drop `contact.email`), `web/tests/unit/schemas.test.ts`, `content/{example,real}/site.yaml` and `web/tests/fixtures/content/{example,real}/site.yaml` (drop `contact.email`), `web/tests/e2e/footer.spec.ts` (site type only), `web/Dockerfile` (drop `npx playwright install …`), `web/nginx/default.conf.template`, `web/src/components/site/Header.astro` (Resume link only when `hasResumePdf()`; Contact stays), `web/src/pages/about.astro` (import line only), `web/tests/e2e/resume.spec.ts` (rewrite), `deploy/smoke.sh`, `web/lighthouserc.cjs` (drop the `/print/` filter)
- Delete: `web/scripts/render-resume.mjs`, `web/src/pages/print/resume.astro`, `web/src/layouts/Print.astro`, `web/src/lib/resume.ts`, `web/tests/unit/render-resume.test.ts`, `web/tests/unit/resume.test.ts`

**Interfaces:**
- Consumes: `contentSetDir()` (Task 1).
- Produces: `resumePdf(): AstroIntegration` — on `astro:build:done` copies `<contentSetDir()>/resume.pdf` to `dist/resume.pdf`, else logs `warn: content/<set>/resume.pdf is missing; /resume.pdf is left out and resume links are hidden`; `hasResumePdf(): boolean` for components. `findContactLeaks(text: string): string[]` (email-address pattern and `mailto:`; ignores asset names like `icon@2x.png` whose "TLD" is a file extension) and `scanDist(dist: string): { file: string; hit: string }[]` (every `.html`, `.js`, `.mjs`, `.json`, `.xml`, `.txt`, `.webmanifest` under `dist`; `resume.pdf` and binaries skipped); `check-contact.mjs` prints each hit and exits 1. nginx: `/resume`, `/resume.html`, `/Bogdan-Pozderca-Resume.pdf` → 301 `/resume.pdf` when `$document_root/resume.pdf` exists, else 301 `/about`; `/index.php` → 301 `/`.

- [ ] **Step 1: Write failing tests.** `resume-pdf.test.ts`: copies the file when present; warns and copies nothing when absent (temp dirs, fake logger). `resume.spec.ts`: untagged tests (example set): "`/resume.pdf` is a PDF" (200, `application/pdf`, body starts with `%PDF-`), "the header links the resume"; `@real` (real has no PDF yet): "`/resume.pdf` is 404 and no page links it" across every route. Keep `findPrivateData` on the example PDF's extracted text only if it is plain; otherwise drop it with a one-line reason in the commit body. `contact-scan.test.ts`:

```ts
it("finds a planted address and a mailto", () => expect(findContactLeaks('x <a href="mailto:someone@example.org">')).toEqual(["mailto:", "someone@example.org"]));
it("ignores retina asset names and CSS at-rules", () => expect(findContactLeaks('url(icon@2x.png) @media (x){}')).toEqual([]));
it("scans html, js and json in dist and skips the resume", ...);   // temp dist: planted address in a.js and data.json → two hits; resume.pdf containing one → none
it("the site schema has no email field", ...);   // siteSchema.shape.contact has keys linkedin and github only
```

Red proof: before the content edit, `CONTENT_SET=example npm run build` must fail on the scan if any address still renders; afterwards it passes.
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/resume-pdf.test.ts tests/unit/experience.test.ts && E2E_PORT=4609 npx playwright test tests/e2e/resume.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The example PDF is a one-page US Letter placeholder ("Example resume" plus the example site name), under 10 KB, made with any local tool and committed as a binary. nginx uses `if (-f $document_root/resume.pdf) { return 301 /resume.pdf; } return 301 /about;` inside each exact-match location (only `return` inside `if`). `smoke.sh`: remove the `/print/resume` check; the redirect check expects `/resume.pdf` when `/resume.pdf` is 200, else `/about`, and `/index.php` → `/`.
- [ ] **Step 4:** Run the Step 2 command, then **Gates** with ports 4609/4659. Then the image smoke for both sets: `docker build -f web/Dockerfile --build-arg CONTENT_SET=<set> -t ghcr.io/bogderp/site-web:local .` (and the api image), `IMAGE_TAG=local WEB_PORT=8093 SITE_ENV=local docker compose -p t9smoke -f deploy/site.compose.yml up -d --wait && deploy/smoke.sh http://127.0.0.1:8093`, then `down`. Expected: every line `ok`; example redirects to `/resume.pdf`, real to `/about`; the build log has no Playwright download; `git grep -n "pdf-lib\|render-resume\|print/resume" -- web deploy .github` is empty; `git grep -nE "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}" -- content web/src` is empty; both image builds run the scan and pass.
- [ ] **Step 5:** Commit: `Serve the owner's resume PDF, drop the render pipeline and keep addresses out of the build`.

### Task 10: Re-skin /work/<slug>

**Files:**
- Modify: `web/src/pages/work/[slug].astro`, `web/src/components/work/WorkVisual.astro`, `web/src/components/work/visuals/{Briefing,MachineState,Pairing,Pipeline}.astro`, `web/src/components/work/WorkFeature.astro` (palette only; Task 12 uses it on `/about`), `web/tests/e2e/work.spec.ts`

**Interfaces:**
- Consumes: tokens (Task 3); `work` collection (unchanged schema, `visual` enum unchanged).
- Produces: case studies with content and structure kept, each visual a static SVG in `--c1`/`--c2` and neutrals (`aria-hidden`, alt text kept on the figure), no `data-scene`, `data-animate` or `lib/signal` import; `view-transition-name` on the `h1` and visual kept.

- [ ] **Step 1: Write failing tests** in `work.spec.ts`: "visuals are static palette SVGs" (no `[data-scene]`, `[data-animate]` or `canvas`; at least one stroke or fill resolves to the accent pair), "loads no JavaScript", "keeps the view-transition names". Keep the existing content tests.
- [ ] **Step 2:** Run `cd web && E2E_PORT=4610 npx playwright test tests/e2e/work.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Replace the machine-state signal strip with an abstract segmented bar in the pair; no industrial motifs.
- [ ] **Step 4:** Run the Step 2 command and `tests/e2e/transitions.spec.ts`, then **Gates** with ports 4610/4660.
- [ ] **Step 5:** Commit: `Re-skin the case studies with static palette visuals`.

### Task 11: Profile and fix the scroll

**Files:**
- Modify: `web/src/particles/{director,engine,shaders,scroll}.ts` (as the profile dictates), `web/src/components/story/*.astro` (CSS only, if the profile names them)
- Create: `web/tests/e2e/perf-scroll.spec.ts`, `web/tests/e2e/helpers/frames.ts`

**Interfaces:**
- Consumes: Task 8 director.
- Produces: smooth scroll on the director the formations build on; `helpers/frames.ts`: `instrumentFrames(page): Promise<void>` (wraps `getBoundingClientRect`, `offsetTop/Height/Width` getters, `getComputedStyle`, `texImage2D`, `texSubImage2D`, `bufferData` with counters scoped to rAF callbacks; counts style and attribute mutations under `main` and `nav.timeline`), `readFrames(page): Promise<{ layoutReads: number; uploads: number; loads: number; mutations: number; frames: number; loafP95: number; tickMsMedian: number }>`.

- [ ] **Step 1: Profile first, red.** Port the spike page into the dev route temporarily (not committed) or use `/` with all spike formations registered on the dev page, and record a Chrome performance trace (CDP `Tracing`) of a 3-beat wheel scroll at 1440×900, unthrottled and at 4× CPU. Measure CPU per frame (director tick), GPU time (`EXT_disjoint_timer_query_webgl2` where available, the spike's `?debug` HUD), uploads per frame and layout reads during scroll. Check at least: per-frame style writes to copy (the spike's opacity/transform/visibility on every `.copy`), sticky sections, the fixed vignette layer, Lenis driven after a heavy GL submit, curl noise cost (18 `snoise` per particle per substep), substep count at 60 Hz, `gl.getError`/sync calls, and texture uploads outside formation loads. Write the findings (numbers before) into the task report.
- [ ] **Step 2: Write `perf-scroll.spec.ts`** (w1440 and w375, `/`):

```ts
test("no layout reads inside the frame loop while scrolling", ...);   // instrumentFrames; scroll 3 beats; layoutReads === 0
test("uploads happen only when a formation loads", ...);              // uploads === loads × 2 and at most 1 load per frame
test("steady scroll inside a beat writes no DOM", ...);              // mutations === 0 between two beat boundaries
test("nothing integrates a hidden-tab gap", ...);                     // hide 5 s via CDP Page.setWebLifecycleState frozen→active: next frame dt ≤ 1/20; canvas data-level unchanged
test("report frame cost", ...);                                       // attach loafP95, tickMsMedian, frames; asserted: no long animation frame over 200 ms after warm-up, tickMsMedian ≤ 4 ms unthrottled
```

- [ ] **Step 3:** Run `cd web && E2E_PORT=4611 npx playwright test tests/e2e/perf-scroll.spec.ts`. Expected: record which fail; any that pass already still stand as guards.
- [ ] **Step 4: Fix each cause at its source** (examples: no per-frame copy writes, only change-driven attribute writes; one rAF loop with Lenis first; cheaper turbulence, e.g. curl from a lower-cost noise or evaluated once per frame instead of per substep; analytic damped-spring step so 60 Hz needs one substep; uploads spread across frames). Never raise a threshold. Re-trace and record the numbers after.
- [ ] **Step 5:** Run the Step 3 command, `tests/e2e/director.spec.ts`, then **Gates** with ports 4611/4661. Expected: all pass.
- [ ] **Step 6:** Commit: `Fix the story scroll's frame cost before building formations`. Body: the cause and before/after numbers.

### Task 12: Re-skin /about

**Files:**
- Modify: `web/src/pages/about.astro`, `web/src/components/site/Header.astro` (Work link only), `web/tests/e2e/about.spec.ts`, `web/tests/e2e/layout.spec.ts` (nav assertion only), `web/tests/e2e/transitions.spec.ts` (feature-to-page tests from `/about`)

**Interfaces:**
- Consumes: `site` (incl. `origin`, `interests`, `pillars`), `experience`, `projects`, `archive`, featured `work`; `ContactForm` (Task 23); `groupByCompany` (Task 9, `lib/experience.ts`); `WorkFeature` (Task 10).
- Produces: `/about` as the full profile in reading order, one `section` per `ABOUT_SECTIONS` id in that order: `summary` (`about_short`, `about_long`, and the Romanian/US `site.origin` line, omitted when absent), `pillars` ("What I work on", moved from the old home), `experience` (static list grouped by company, no `CareerScene`), `work` (featured case studies via `WorkFeature`; with none, a one-line pointer to the experience so `/about#work` never dangles), `education`, `skills`, `projects`, `archive`, `activities`, `interests` ("Off the clock" from `site.interests`), `contact` (`ContactForm` from Task 23); an optional small static SVG emblem; no WebGL, no JS. Nav "Work" points to `/about#work` when featured work exists.

- [ ] **Step 1: Write failing tests** in `about.spec.ts`: "renders every ABOUT_SECTIONS id as a section, in order" (section ids === `ABOUT_SECTIONS`, so more-links to them resolve), "has no career scene or canvas", "shows the origin line when the set has one", "lists pillars and featured work", "loads no JavaScript"; `transitions.spec.ts`: "a feature title on /about and its page heading share a transition name"; `layout.spec.ts`: the Work link points to `/about#work` when featured work exists.
- [ ] **Step 2:** Run `cd web && E2E_PORT=4612 npx playwright test tests/e2e/about.spec.ts tests/e2e/transitions.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the Step 2 command, then **Gates** with ports 4612/4662.
- [ ] **Step 5:** Commit: `Re-skin /about and rehome the pillars and selected work`.

### Task 13: Drag, touch, touchpad and hover

**Files:**
- Create: `web/src/particles/input.ts`, `web/tests/unit/input.test.ts`, `web/tests/e2e/interaction.spec.ts`
- Modify: `web/src/particles/director.ts`, `web/src/particles/dev.ts` (fixed-clock probe), `web/src/components/story/Beat.astro` (drag hint markup, `aria-hidden`)

**Interfaces:**
- Consumes: director, `engine.readState()`.
- Produces: `lockAxis` per Shared Interfaces; `dragStep(state, input, dt): state` (pure; yaw/pitch, inertia that settles to the view's idle spin or swing, pitch clamped to [−0.45, 0.65] with a 0.25 rubber band, `YAW_PER_PX` 0.0065, `PITCH_PER_PX` 0.0045 as in the spike). Mouse and pen: drag rotates and tilts. Touch: first movement over 6 px locks the axis; `x` rotates (yaw only), `y` is left to native scroll (`touch-action: pan-y` on the canvas). Touchpad: wheel with `|deltaX| > |deltaY|` over the formation region rotates and is `preventDefault`ed; vertical wheel scrolls. Drag only on beats whose `view.drag` is true. Hover ripple: bounded, never scatters; no ripple under touch.

- [ ] **Step 1: Write failing tests**:

```ts
// input.test.ts
it("locks to x on a mostly horizontal first move", () => expect(lockAxis(8, 3)).toBe("x"));
it("locks to y on a mostly vertical first move", () => expect(lockAxis(2, -9)).toBe("y"));
it("waits until the move passes 6 px", () => expect(lockAxis(3, 4)).toBeNull());
it("pitch rubber-bands past its limits and springs back", ...);
it("inertia settles to the idle spin at 60, 120 and 240 Hz alike", ...);   // same yaw within 1e-3 after 2 s simulated at each rate
```

`interaction.spec.ts`:

```ts
test("dragging rotates the formation", ...);           // w1440 mouse drag 200px on #msu: canvas data-yaw changes
test("a vertical touch swipe scrolls and does not rotate", ...);   // hasTouch: swipe up on the canvas region: scrollY grows, data-yaw unchanged
test("a horizontal touch swipe rotates and does not scroll", ...);
test("a horizontal touchpad swipe rotates", ...);      // page.mouse.wheel(120, 0) over the formation: data-yaw changes, scrollY unchanged
test("hover makes a ripple that never scatters", ...); // dev page `?clock=fixed`, then `&hover=0,0`: readState after 1.5 s each; max particle displacement between the runs ≤ 0.6 world units, bounding box grows ≤ 5%
test("text stays selectable over the canvas", ...);    // drag-select a beat body: selection text equals the body's first words; data-yaw unchanged
test("no drag on beats whose view disallows it", ...);
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/input.test.ts && E2E_PORT=4613 npx playwright test tests/e2e/interaction.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Pointer events store raw values only; the frame loop converts (spike pattern). Expose `data-yaw` (rounded, written at most every 250 ms) for tests.
- [ ] **Step 4:** Run the Step 2 command, `tests/e2e/perf-scroll.spec.ts`, then **Gates** with ports 4613/4663.
- [ ] **Step 5:** Commit: `Rotate formations by drag, touch and touchpad with a soft hover ripple`.

### Task 14: Hello formations: name and roots

**Files:**
- Create: `web/src/particles/data/roots.bin`, `web/scripts/build-roots-data.mjs`, `web/tests/unit/formation-hello.test.ts`, `web/tests/e2e/formations-hello.spec.ts`
- Modify: `web/src/particles/formations/{name,roots}.ts`, `web/src/particles/modes/travel.ts`

**Interfaces:**
- Consumes: `FormationDef`, `Writer`, `MODE.TRAVEL`, `uAlt`, `uBeat` (Task 2); `expectWellFormed`.
- Produces: `name` (`thread: "main"`; spike `textFormation` stacked "Bogdan / Pozderca." using Archivo's width and weight axes; fitted to the h1 box so the particles land over the HTML name), `roots` (Romania outline in flag tones streaming west across an Atlantic arc and settling as a Michigan outline; colour blends into the act pair on landing; `uAlt` gets the three flag tones toned per theme). Outlines: simplified from Natural Earth admin-0 (Romania) and admin-1 (Michigan) 1:50m, public domain, cited in a comment in `build-roots-data.mjs`; committed `roots.bin` ≤ 20 KB gzip.

- [ ] **Step 1: Write failing tests**: `roots` is well formed at 4096 with the data loaded from disk; the first 10% of `u` order sits east of the last 10% at `uBeat` 0 (Romania east of Michigan in world x); every TRAVEL particle has a target inside the Michigan outline's bounding box; `name` is well formed in jsdom with a stub canvas, or skip with a reason when no 2D canvas exists in the test env and cover it in Step 4's e2e.
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/formation-hello.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** No flag shapes, no stars, no stock icons: outlines and colour only.
- [ ] **Step 4:** Run the Step 2 command; check `?f=name` and `?f=roots` on the dev page in both themes. `formations-hello.spec.ts`: `test("the name forms over the h1", …)` (after `particles:ready` and 3 s, the canvas's brightest pixels fall inside the `h1` box ± 10%) and `test("roots loads its data once", …)` (one `roots.bin` request). Run it with `E2E_PORT=4614`, then **Gates** with ports 4614/4664; report the formation data KB.
- [ ] **Step 5:** Commit: `Form the name and the Romania-to-Michigan roots beat`.

### Task 15: Career formations: genome, network, mosaic

**Files:**
- Modify: `web/src/particles/formations/{helix,network,mosaic}.ts`
- Create: `web/tests/unit/formation-career.test.ts`, `web/tests/e2e/formations-career.spec.ts`

**Interfaces:**
- Consumes: Task 2 types and modes; spike `helixFormation`, `networkFormation`, `mosaicFormation`.
- Produces: `helix` and `helix-unwind` (the helix unwinds into sequence columns), `network` and `network-web` (zooms out into a dense web), `mosaic` and `mosaic-streams` (tiles flow into campaign streams, FLOW mode). Each pair shares a seed so the second reads as a continuation.

- [ ] **Step 1: Write failing tests**: each of the six ids is well formed at 4096 and deterministic; `helix-unwind` columns: x-coordinates cluster into ≥ 8 distinct columns (histogram); `network-web` bounding box ≥ 1.4× `network`'s with ≥ 2× edge particles; `mosaic-streams` has ≥ 30% FLOW-mode points.
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/formation-career.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** (port, then the three variants).
- [ ] **Step 4:** `formations-career.spec.ts`: scrolling from `#msu` to `#creators` fires one `formation:load` per formation id with no `pageerror`. Run it with `E2E_PORT=4615`, then **Gates** with ports 4615/4665.
- [ ] **Step 5:** Commit: `Port the career formations and add their second beats`.

### Task 16: Now and How I work formations: agents, stage paths, ask, pillars

**Files:**
- Modify: `web/src/particles/formations/{agents,pillars}.ts`, `web/src/particles/modes/sequence.ts`
- Create: `web/tests/unit/formation-now.test.ts`, `web/tests/e2e/formations-now.spec.ts`

**Interfaces:**
- Consumes: spike `agentFormation`; `MODE.SEQUENCE`.
- Produces: `agents` with camera `ask` (pull back and dim so the invitation reads); `agent-paths` (same geometry, nodes laid out as the stage chain; with focus k the paths up to stage k light via SEQUENCE and later stages dim, so scrolling the stage beats lights the stages in sequence; without focus every stage cycles); `pillars` (three abstract shapes in pillar order, e.g. a branching agent tree, a layered stack, a lattice foundation; focus k builds shape k, so pillar beats morph shape to shape; no logos or icons).

- [ ] **Step 1: Write failing tests**: `agents`, `agent-paths` (focus 1…8 and none) and `pillars` (focus 1…3) well formed and deterministic; `agent-paths` node positions equal `agents` node positions (same seed); with focus k, lit SEQUENCE points belong only to stages ≤ k and `u` is monotonic along each lit path; the three `pillars` shapes differ pairwise (mean nearest-point distance ≥ 0.5 world units); `cameras.ask.zoom` < 1.
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/formation-now.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `formations-now.spec.ts`: the ask beat's button stays above the canvas and clickable at w375 and w1440; scrolling the stage beats fires one `formation:load` per `buildKey`; the `built` beat's more-link to `/agents` is clickable over the canvas. Run with `E2E_PORT=4616`, then **Gates** with ports 4616/4666.
- [ ] **Step 5:** Commit: `Light the agent graph's tool-call paths and frame the ask beat`.

### Task 17: Chicago

**Files:**
- Create: `web/scripts/build-chicago-data.mjs`, `web/src/particles/data/chicago.bin`, `web/tests/unit/formation-chicago.test.ts`, `web/tests/e2e/formations-chicago.spec.ts`
- Modify: `web/src/particles/formations/chicago.ts`, `web/src/particles/modes/fountain.ts`

**Interfaces:**
- Consumes: spike `skyline.ts` (address-grid placement: State/Madison origin, 800 units per mile); `MODE.FOUNTAIN`.
- Produces: `chicago` with cameras `fountain` and `skyline`; default view from Lake Michigan looking west. Must include: the Chicago River main stem plus the start of the north and south branches; the shoreline from about Navy Pier to the Museum Campus, with Navy Pier; Buckingham Fountain in Grant Park — three stacked basins and four sea-horse groups as clusters, water as FOUNTAIN particles; the ten tallest downtown buildings with footprints, heights and silhouettes (spires and setbacks), list and heights from one cited public source (CTBUH Skyscraper Center or Wikipedia's "List of tallest buildings in Chicago", with retrieval date) recorded in a comment in `chicago.ts` and `build-chicago-data.mjs`; filler blocks at plausible heights elsewhere on the grid, seeded. Outlines (river, shore, pier) from OpenStreetMap (ODbL, attribution in the comment) or Natural Earth, simplified. `chicago.bin` ≤ 80 KB gzip; total formation data stays ≤ 150 KB.

- [ ] **Step 1: Write failing tests**:

```ts
it("is well formed and deterministic", () => expectWellFormed(chicagoDef, 8192));
it("has exactly the ten cited towers, tallest first, at their cited heights", ...);   // TOWERS table: length 10, heights descending, each within 1% of the cited metres after the formation's height scale
it("places the river with a main stem and both branch starts", ...);   // river polylines: 3, branches meet the stem within 50 m
it("puts the fountain in Grant Park east of Michigan Avenue and south of the river", ...);
it("models three basins and four sea-horse clusters", ...);   // fountain parts: basins 3 with descending radii upward; seahorse clusters 4 at 90° spacing
it("keeps Navy Pier on the shoreline east of the river mouth", ...);
it("default view looks west from the lake", ...);   // view and camera yaw put the lake (east) nearest the camera
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/formation-chicago.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Data script reads the cited tables and outlines committed under `web/scripts/data/` (small, attributed), writes `chicago.bin`; `chicago.ts` decodes it and builds points. Camera `fountain` eases to Grant Park; `skyline` frames the towers behind the contact links.
- [ ] **Step 4:** `formations-chicago.spec.ts`: deep link `/#chicago-fountain` reaches the fountain camera (canvas `data-camera` "fountain"); the contact form stays readable and usable over it in both themes (axe clean). Run with `E2E_PORT=4617`, then **Gates** with ports 4617/4667; report the formation data KB.
- [ ] **Step 5:** Commit: `Model downtown Chicago with the river, shoreline, Navy Pier and Buckingham Fountain`.

### Task 18: Off the clock formations

**Files:**
- Modify: `web/src/particles/formations/{games,snowboard,music}.ts`, `web/src/particles/modes/{fall,pulse,spray}.ts`
- Create: `web/tests/unit/formation-off.test.ts`, `web/tests/e2e/formations-off.spec.ts`

**Interfaces:**
- Consumes: `MODE.FALL`, `MODE.PULSE`, `MODE.SPRAY`, `uPulse`.
- Produces: `games` (an original pixel-art controller with a d-pad, breaking into falling blocks; nothing resembling an existing console, character or game), `snowboard` (a mountain ridge with a carved S-trail and a powder spray), `music` (a ring of equalizer bars driven by a synthetic beat: the director feeds `uPulse` from a seeded 120 BPM pattern; no audio).

- [ ] **Step 1: Write failing tests**: all three well formed and deterministic; `games` points lie on a pixel grid (x and y multiples of the cell size within 1e-6) at `uBeat` 0; `music` bars: ≥ 24 bars evenly spaced on a ring; `snowboard` trail crosses the ridge centreline at least twice (an S).
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/formation-off.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `formations-off.spec.ts`: each beat loads its formation with no `pageerror`. Run with `E2E_PORT=4618`, then **Gates** with ports 4618/4668.
- [ ] **Step 5:** Commit: `Add the games, snowboarding and music formations`.

### Task 19: Retire the industrial leftovers

**Files:**
- Delete: `web/src/components/scenes/{SignalScene,StateScene,CareerScene,AgentGraph}.astro`, `web/src/lib/{signal,timeline}.ts`, `web/tests/unit/{scenes,signal,timeline}.test.ts` (`lib/graph.ts` stays: `AgentGraphStatic` uses it)
- Modify: `web/src/styles/global.css` (remove industrial `--color-*` tokens and their utilities), `web/src/content/schemas.ts` (remove `nameplate`), `content/{example,real}/site.yaml`, `web/tests/fixtures/content/{example,real}/site.yaml`, `content/eggs.yaml` (only nameplate references), `web/tests/unit/schemas.test.ts`, `web/scripts/chunk-report.mjs` (drop the GSAP special case), `web/tests/unit/chunk-report.test.ts`, `web/tests/e2e/static.spec.ts` (type of `site` only)

**Interfaces:**
- Produces: no industrial names, components or tokens left. Kept: `scenes/boot.ts`, `scenes/tier.ts`, `particles/warm-gl.ts`, budget and chunk-report scripts, Lighthouse config.

- [ ] **Step 1:** Run `git grep -nE "andon|nameplate|signal-blue|gun-metal|aluminum|spindle|off-piste-trace|SignalScene|StateScene|CareerScene|AgentGraph\b|gsap|data-animate" -- web content ':!*.lock'`. Expected now: hits (the red list).
- [ ] **Step 2: Delete and edit** per Files. Keep the 404 copy "off-piste".
- [ ] **Step 3:** Rerun the Step 1 grep. Expected: no hits except intentional copy. Then **Gates** with ports 4619/4669.
- [ ] **Step 4:** Commit: `Remove the last industrial components, tokens and the nameplate field`.

### Task 20: Posters

**Files:**
- Create: `web/scripts/capture-posters.mjs`, `web/public/posters/*.{avif,webp}`, `web/tests/unit/posters.test.ts`
- Modify: `web/package.json` + lock (`sharp` devDependency; script `posters`), `web/src/particles/dev.ts` (`still=1` renders the settled final frame, transparent ground off, sized to the poster box), `web/src/components/story/Poster.astro` (remove the missing-box branch once every key exists; keep it as a build error instead)

**Interfaces:**
- Consumes: dev page (Task 2), registry (Task 8), every formation (Tasks 14–18), `posterKey` (Task 1).
- Produces: `npm run posters` — builds with `DEV_PAGES=1`, serves `dist` on `E2E_PORT` (default 4620), and for every distinct `posterKey` across `content/example`, `content/real` and `web/tests/fixtures/content` stories, in both themes, renders `/dev/particles?f=…&camera=…&theme=…&still=1&clock=fixed` at 1200×900 CSS px dpr 1, waits for the `frame` event after settling (fixed clock, 4 s simulated), captures the canvas, writes `<key>-<theme>.avif` (quality 50) and `.webp` (quality 75) with sharp. Regenerated by hand when a formation changes; CI never runs it. `Poster.astro` fails the build when a key's file is missing.

- [ ] **Step 1: Write the failing test** `posters.test.ts`:

```ts
it.each(sets)("every beat in %s has a poster in both themes and formats", (set) => {
  for (const b of flattenStory(loadStory(set))) for (const t of ["dark", "light"]) for (const ext of ["avif", "webp"])
    expect(existsSync(`public/posters/${posterKey(b.beat)}-${t}.${ext}`), `${posterKey(b.beat)}-${t}.${ext}`).toBe(true);
});
it("keeps posters small", ...);   // each file ≤ 120 KB
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/posters.test.ts`. Expected: FAIL (no posters).
- [ ] **Step 3: Implement** the script and run `npm run posters`. Look at every poster in both themes; a blank or clipped one is a bug in the still mode, not in the test.
- [ ] **Step 4:** Add to `story.spec.ts`: `test("with JS off every beat shows its poster for the scheme", …)` (dark and light: each `figure.poster img` has a `currentSrc` ending in `-<scheme>.avif` or `.webp` after scrolling it into view) and `test("posters below the first screen load lazily", …)`. Run `npm test -- tests/unit/posters.test.ts && E2E_PORT=4620 npx playwright test tests/e2e/story.spec.ts`, then **Gates** with ports 4620/4670. Expected: all pass; `/` CLS ≤ 0.02 and LCP still the `h1`.
- [ ] **Step 5:** Commit: `Capture a dark and light poster for every beat`. Body: posters are hand-regenerated with `npm run posters` whenever a formation changes.

### Task 21: Final gates and whole-branch review

**Files:** none planned; fixes go where the review points, each in its own commit.

- [ ] **Step 1:** From a clean checkout of the merged branch (`rm -rf node_modules dist && npm ci && npx playwright install --with-deps chromium`, nothing on port 8000): **Gates** with ports 4621/4671, the fixture story run (`CONTENT_DIR=tests/fixtures/content E2E_PORT=4672 npx playwright test tests/e2e/story.spec.ts`), and the image smoke for both sets as in Task 9. Expected: everything passes at `error`; record `/` initial and total JS, formation data KB, and every route's Lighthouse scores.
- [ ] **Step 2: Whole-branch review** (fresh reviewer, diff `1e4cbb3..HEAD`, spec and this plan in hand). Checklist:
  - Spec coverage: every section of the spec maps to merged code and tests (story data, page, timeline, scroll, interaction, themes, palette, other pages, resume, fallbacks, posters, performance, content, ask, eggs API, retirement).
  - Kept phase 2 infrastructure, reviewed explicitly (this replaces the separate 2b review): `scenes/boot.ts` (idle import, reduced-motion listener, memoised retry), `scenes/tier.ts` (`slowWindow` window and 1 s cap; levels never step up), the GPU warm-up (`particles/warm-gl.ts`: 1 s cut-off, worker errors suppressed, blob URL revoked), `budget-lib.mjs` and `check-budget.mjs` (worker chunks counted, formation data counted, `/dev/` skipped, `PERF_GATES` default `error`), `chunk-report.mjs`, `e2e-server.mjs`, `lighthouserc.cjs` matrix.
  - Gates: all at `error`, no `warn` in CI, no threshold raised anywhere in the diff.
  - Fallbacks: JS off, reduced motion (including mid-session), no WebGL2, engine failure, stalled chunk, lost context: each covered by a passing test.
  - Contact: the output scan runs in the build, the budget step and both image builds; no address or `mailto:` in content, `web/src`, `dist` or API responses; `CONTACT_TO` and `SMTP_*` appear only as names in compose, docs and settings; the form degrades to LinkedIn when the API is down.
  - Going deeper: every more-link resolves in both sets, Skip the story and header Contact/Resume behave, `/about` follows `ABOUT_SECTIONS`, `/agents` keeps intro, guardrail, stages and ask Q&A.
  - Engine API: `setPalette` and `setDispersion` exist, have no key listener, and return the formation intact.
  - Public-repo hygiene: banned-terms grep on files, added lines and commit messages; no employer-confidential detail; employer names only where `content/real` used them before this branch.
  - Code comments within the limits; no dead code from the spike (`?debug` HUD only on the dev page or removed).
- [ ] **Step 3:** Fix every finding the lead accepts, re-run Step 1, then report: test counts, budgets, Lighthouse scores, the real story copy still awaiting owner review, and that `content/real/resume.pdf` is still missing (real builds redirect old resume URLs to `/about`).

### Task 22: Contact API

Wave 1 (claims `api/**`, `deploy/site.compose.yml`, `deploy/RUNBOOK.md`, `web/nginx/default.conf.template`, `deploy/smoke.sh`; no other wave-1 task touches them).

**Files:**
- Create: `api/app/contact.py` (router), `api/app/mailer.py`, `api/app/ratelimit.py`, `api/tests/test_contact.py`
- Modify: `api/app/config.py`, `api/app/main.py` (include the router; mailer on `app.state`), `api/tests/conftest.py` (fake mailer fixture), `deploy/site.compose.yml` (env names), `deploy/RUNBOOK.md` (owner-only env list), `web/nginx/default.conf.template` (`location = /api/contact` with `client_max_body_size 16k`, same proxy headers as `/api/`), `deploy/smoke.sh` (one honeypot POST)

**Interfaces:**
- Consumes: the `config.py`/`main.py`/`status.py` patterns and `api/tests/conftest.py` (`make_client`).
- Produces: `POST /api/contact`, accepting `application/x-www-form-urlencoded` (parsed with stdlib `urllib.parse.parse_qs` from the raw body; no new dependency) and `application/json`. Fields: `name` (1–100 chars), `email` (3–254, one `@`, a dot in the domain), `message` (10–5000), `website` (honeypot, must be empty), `elapsed` (optional ms since the form rendered; JS fills it), `return` (optional, `/` or `/about` only; default `/about`). Settings (env only, no defaults that look real): `CONTACT_TO`, `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `CONTACT_DAILY_CAP` (50), `CONTACT_MIN_MS` (3000). `Mailer` protocol `send(subject: str, body: str, reply_to: str) -> None`; `SmtpMailer` uses `smtplib.SMTP` + `starttls` + `login`; tests inject `FakeMailer` (records messages, can be told to raise). `RateLimiter(db: Path)` on stdlib `sqlite3` (WAL) in `data_dir`: 3 per IP per rolling hour, `CONTACT_DAILY_CAP` per UTC day. Client IP: the first `X-Forwarded-For` entry when the peer is a private address, else the peer.
- Responses: JSON callers (`Accept: application/json`) get `{"status": "sent"}` 200, `{"status": "invalid", "fields": [...]}` 422, `{"status": "limited"}` 429, `{"status": "unavailable"}` 503 (SMTP unconfigured or failing). Form callers get `303` to `<return>#contact-sent` or `<return>#contact-error`. Honeypot hits and `elapsed` < `CONTACT_MIN_MS` answer exactly like a success and send nothing. No response body, header or log line ever contains `CONTACT_TO`, `SMTP_*` values or the visitor's message.

- [ ] **Step 1: Write failing tests** in `test_contact.py` (settings via env with `CONTACT_TO=owner@test.invalid`, fake mailer):

```python
def test_json_send_mails_once_with_reply_to(client, mailer): ...      # 200 {"status": "sent"}; one message; reply_to == visitor email; body has name and message
def test_form_post_redirects_303_to_sent(client, mailer): ...          # form-encoded, return=/ → 303, Location "/#contact-sent"
def test_invalid_fields_422_json_and_303_error_for_forms(client): ...  # short message → 422 fields ["message"]; same as form → 303 "/about#contact-error"
def test_rejects_foreign_return_paths(client): ...                     # return=https://evil.example → Location "/about#contact-error"
def test_honeypot_looks_sent_and_sends_nothing(client, mailer): ...
def test_too_fast_looks_sent_and_sends_nothing(client, mailer): ...    # elapsed=500
def test_fourth_message_from_one_ip_in_an_hour_is_limited(client, mailer): ...   # three 200s then 429; another IP still 200
def test_daily_cap_limits_everyone(client, mailer, monkeypatch): ...   # CONTACT_DAILY_CAP=2
def test_smtp_failure_is_unavailable(client, mailer): ...              # mailer raises → 503 {"status": "unavailable"}
def test_unconfigured_smtp_is_unavailable(make_client, monkeypatch): ...
@pytest.mark.parametrize("case", ["sent", "invalid", "limited", "unavailable", "form"])
def test_never_echoes_the_recipient(client, mailer, case): ...         # "owner@test.invalid" not in body, headers or caplog
def test_trusts_forwarded_for_only_from_private_peers(): ...           # client_ip unit test
```

- [ ] **Step 2:** Run `cd api && uv run pytest tests/test_contact.py`. Expected: FAIL.
- [ ] **Step 3: Implement.** Check FastAPI's current `Request.body()` and response docs through Context7. Subject: `Site message from <name>`; plain-text body; no HTML. Compose adds `CONTACT_TO: ${CONTACT_TO:-}`, `SMTP_HOST: ${SMTP_HOST:-}` and the rest by name only; the runbook's stack-variable table adds each as owner-only ("set in Portainer, never in the repo"). `smoke.sh` posts a honeypot-filled JSON message and expects 200 `{"status":"sent"}` with no `@` in the body.
- [ ] **Step 4:** Run `cd api && uv run ruff check && uv run ruff format --check && uv run pytest`. Expected: all pass. Then the image smoke as in Task 9 Step 4 with the current images (example set). Expected: every line `ok`.
- [ ] **Step 5:** Commit: `Add a rate-limited contact endpoint that mails the owner`.

### Task 23: Contact form

Wave 3 (claims `web/src/components/contact/**`, `web/src/contact/**`, `web/src/components/story/SayHello.astro`, `web/tests/e2e/contact.spec.ts`).

**Files:**
- Create: `web/src/components/contact/ContactForm.astro`, `web/src/contact/enhance.ts`, `web/tests/unit/contact-enhance.test.ts`, `web/tests/e2e/contact.spec.ts`
- Modify: `web/src/components/story/SayHello.astro` (render `ContactForm` with `return="/"`)

**Interfaces:**
- Consumes: `POST /api/contact` contract (Task 22); `site.contact.linkedin`.
- Produces: `ContactForm` (props `returnTo: "/" | "/about"`): `<form id="contact" method="post" action="/api/contact">` with labelled `name`, `email` (`type="email"`), `message` (`maxlength` 5000), visually hidden `website` honeypot (`tabindex="-1"`, `autocomplete="off"`, label "Leave this empty"), hidden `return` and `elapsed`; `#contact-sent` and `#contact-error` messages shown by `:target` for the no-JS 303; an offline message ("I can't send messages right now. Reach me on LinkedIn.") linking LinkedIn. `enhance(form: HTMLFormElement, fetchFn = fetch): void` — fills `elapsed` on submit, posts JSON, shows sent / invalid (per-field) / limited / offline inline in an `aria-live="polite"` region, disables the button while sending; network error, 5xx or non-JSON → offline. Never renders an address. Script is a small module on the pages that render the form.

- [ ] **Step 1: Write failing tests**. `contact-enhance.test.ts` (jsdom, fake fetch): "sends JSON with elapsed and shows sent", "marks invalid fields", "shows offline on a network error and on 503", "shows limited on 429". `contact.spec.ts` (`@both`, on `/about` and the last beat of `/`):

```ts
test("works without JS: posts the form natively", ...);   // javaScriptEnabled false: form method post, action /api/contact; #contact-sent shows when the URL hash is #contact-sent
test("sends in place with JS", ...);                        // route /api/contact fulfil {status:"sent"}: sent message visible, URL unchanged
test("with the API dead it says so and points to LinkedIn, never an address", async ({ page }) => {
  await page.route("**/api/contact", (r) => r.continue({ url: "http://127.0.0.1:59999/api/contact" }));   // nothing listens on 59999
  // fill and submit; expect the offline message and a LinkedIn link; page HTML has no "mailto:" and no address pattern
});
test("the honeypot is hidden from people and skipped by keyboard", ...);
test("the header Contact link lands on the form", ...);     // from /agents: click Contact → /about#contact, form in view
test("axe is clean on the form in both themes", ...);
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/contact-enhance.test.ts && E2E_PORT=4623 npx playwright test tests/e2e/contact.spec.ts`. Expected: FAIL (the `/about` cases stay skipped until Task 12 places the form there; they run from wave 4 on).
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the Step 2 command, then **Gates** with ports 4623/4673 (the scan from Task 9 must pass on both sets).
- [ ] **Step 5:** Commit: `Add a progressively enhanced contact form that degrades to LinkedIn`.

### Task 24: The build showcase (/making-of)

Wave 7, beside Task 20 (claims `content/{example,real}/build-log.yaml`, `web/tests/fixtures/content/{example,real}/build-log.yaml`, `web/src/content/schemas.ts`, `web/src/content.config.ts`, `web/src/lib/build-log.ts`, `web/src/pages/making-of.astro`, `web/src/components/making-of/**`, `web/src/components/site/Footer.astro`, `web/src/pages/agents.astro`, and the tests below; Task 20 touches none of them). Spec: "About this site (the build showcase)", plus "Mobile".

**Files:**
- Create: `web/src/lib/build-log.ts`, `web/src/pages/making-of.astro`, `web/src/components/making-of/{Figures,Pipeline,Stories}.astro`, `content/example/build-log.yaml`, `web/tests/fixtures/content/example/build-log.yaml`, `web/tests/unit/build-log.test.ts`, `web/tests/e2e/making-of.spec.ts`
- Modify: `web/src/content/schemas.ts` (`buildLogSchema`), `web/src/content.config.ts` (`buildLog` collection), `web/src/components/site/Footer.astro` ("About this site" link), `web/src/pages/agents.astro` (one closing link line), `web/tests/e2e/footer.spec.ts`, `web/tests/e2e/agents.spec.ts`
- Lead part (not the worker): `content/real/build-log.yaml`, written from the private showcase draft and read by the owner; `web/tests/fixtures/content/real/` gets no build log, so the fixture real set covers the "no page, no link" path.

**Interfaces:**
- Consumes: `contentSetDir()` (Task 1), tokens and the shared shell (Task 3), the story `accent` pair (Task 6), the contact output scan (Task 9).
- Produces: `buildLogSchema` per the spec's content model (`asOf`, `intro`, `figures` 4–10 of `{ id, label, value, unit?, how }`, `stages` 5–12 of `{ id, title, body }`, `stories` 1–12 of `{ id, kind: "pivot" | "caught", title, before, after, outcome }`, `human`, `links` of `{ label, href }` with `href` matching `^(\/|https:\/\/)\S*$`; ids unique per list) and `type BuildLog`; the `buildLog` collection via `glob({ pattern: "build-log.yaml", base: dir })`; `lintBuildLog(log: BuildLog): string[]` in `lib/build-log.ts`, returning `"<path>: <reason>"` for each email address, `mailto:`, `#123` or `ABC-123` reference, `PR`/`ticket` plus a number, hex run of 7+ characters that includes a digit, `.jsonl` or `.superpowers` path, and straight or curly double-quoted span, in every string field. `/making-of` (title "How this site was built"): intro, figures with a "How these are counted" list of each `how`, the pipeline (an `aria-hidden` inline SVG from `stages`, the fix loop as a curve back from review, one hollow "retired" branch per `pivot` story, plus an `<ol>` of the stages), the stories, the human part and the links. No script, no canvas, no import from `particles/`. Optional CSS-only dash motion under `prefers-reduced-motion: no-preference`. Built only when the collection has an entry. Footer: an "About this site" link to `/making-of` after LinkedIn, only when the collection has an entry. `/agents`: a last line "See how this site was built" linking `/making-of`, only when the collection has an entry.

- [ ] **Step 1: Write failing tests.** `build-log.test.ts`:

```ts
it.each(["content/example", "web/tests/fixtures/content/example"])("accepts the build log in %s", (dir) => ...);
it("accepts the real build log when it exists and it lints clean", ...);   // skipped while content/real/build-log.yaml is absent
it("rejects duplicate ids, fewer than 4 or more than 10 figures, a negative value and a mailto href", ...);
it("lints planted leaks", () => {
  const hits = lintBuildLog(withIntro('Mail a@example.org, see #42, ABC-123, PR 7, a1b2c3d, x.jsonl, .superpowers/sdd, "quoted", “curly”'));
  expect(hits).toHaveLength(9);
});
it("does not flag ordinary copy", () => expect(lintBuildLog(withIntro("Built in 3 days with 120 commits and 13 fix rounds."))).toEqual([]));
```

`making-of.spec.ts` (`@both`; every test skips when the set has no `build-log.yaml`):

```ts
test("renders intro, figures, pipeline, stories and links in order", ...);       // headings in spec order; one tile per figure with value and label
test("lists how every figure is counted", ...);                                  // each figure's `how` text under "How these are counted"
test("the diagram is a hidden SVG with one node per stage and a list with the same stages", ...);   // svg[aria-hidden=true] [data-stage] count === stages.length; ol li text === stage titles
test("draws one retired branch per pivot story", ...);
test("loads no JavaScript and no canvas", ...);                                   // jsResources empty, no canvas
test("fits phones: no horizontal overflow at 320, 375 and 1440, two tile columns at 375, links ≥ 44×44", ...);
test("diagram motion is off with reduced motion", ...);                           // computed animation-name "none" on the dash
test("axe is clean in both themes", ...);
```

`footer.spec.ts`: "footer links About this site to /making-of when the set has a build log, and not otherwise" (run with the fixture sets too: `CONTENT_DIR=tests/fixtures/content` example has it, real has not). `agents.spec.ts`: "ends with a link to /making-of when the set has a build log".
- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/build-log.test.ts && E2E_PORT=4624 npx playwright test tests/e2e/making-of.spec.ts tests/e2e/footer.spec.ts tests/e2e/agents.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Example and fixture build logs: placeholder copy, round numbers, the nine spec stages, at least two `pivot` and two `caught` stories, no real employer names, and they lint clean. Mobile first: at 375×812 the diagram is a vertical line with branches to the right, drawn from the same stage data (two SVG layouts switched by a CSS media query, no JS). Check Astro's current `glob` loader docs through Context7 for an empty match.
- [ ] **Step 4:** Run the Step 2 command, then `CONTENT_DIR=tests/fixtures/content E2E_PORT=4624 npx playwright test tests/e2e/footer.spec.ts`, then **Gates** with ports 4624/4674. Expected: all pass; `/making-of` is in the budget and Lighthouse lists for the example set at the other-routes thresholds; the contact scan passes.
- [ ] **Step 5:** Commit: `Add the build showcase page and its footer link`. Body: figures come from a curated build log, never from the private records at build time.
- [ ] **Step 6 (lead, after merge):** write `content/real/build-log.yaml` from the private showcase draft, run `lintBuildLog` (the unit test) and the banned-terms grep on the diff, and send it to the owner to read. Just before Task 21, refresh every figure and `asOf` with the spec's recipes, re-run the unit test and the real-set gates, and commit `Refresh the build showcase figures`. Task 21's review then checks the page against the spec's sanitization rules.

---

## Exit

On the merged branch: every gate at `error` passes for both content sets and the 12-act fixture; CI is green on `rewrite`; the lead views `/` at 1440 and 375 in both themes, with motion, with reduced motion and with JS off, checks the scroll feels smooth on a 120 Hz display, and checks Chicago, the fountain and the roots beat by eye. With SMTP configured on staging, one real message reaches the owner with the visitor as Reply-To. Phase 3 (the ask UI and the eggs) gets its own plan.
