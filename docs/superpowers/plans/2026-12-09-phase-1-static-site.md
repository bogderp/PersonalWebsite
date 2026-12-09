# Phase 1: Static Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page and every scene as its still final frame, plus work pages, `/agents`, `/about`, 404, the footer nameplate and a build-time resume PDF, with budgets and Lighthouse enforced on every route of both content sets. This is the first version the owner deploys to `soap.pozderca.com`.

**Architecture:** Astro prerenders every route from the chosen content set. Scenes are server-rendered SVG and HTML/CSS whose geometry comes from small pure TypeScript modules that phase 2 will reuse for motion. A print-only route renders the resume; `npm run build` then drives headless Chromium over the built site to write `dist/resume.pdf` and fails the build if it is not exactly one US Letter page or contains private data.

**Tech Stack:** Astro 7, TypeScript, Tailwind 4, Vitest (with Astro's container API for components), Playwright, axe, Lighthouse CI, pdf-lib (dev only), marked (build only); Docker, nginx, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-09-site-rewrite-design.md` (phase 1 under "Delivery order"). Scene and copy detail: the owner's private brief, whose absolute path the lead gives in each task brief. Refer to brief sections by heading; never copy case-study specifics from it into code, tests, comments or the example set.

## Global Constraints

Every phase 0 constraint still binds:

- Node 24, npm. Python 3.12, uv. No other package managers.
- Before writing config or code against Astro, Tailwind, Playwright, Lighthouse CI, pdf-lib or marked APIs, check current docs through Context7. Do not write these from memory.
- The repo is public. No secrets, no `.env`, and no employer, customer or internal product names anywhere, including example content, tests and comments. Example content is invented and generic, except the owner's identity (name, location, contact links, education, nameplate), which the example set keeps by the phase 0 ruling.
- No third-party network requests from the built site. Fonts are self-hosted.
- Copy is sentence case. No all-caps labels, no arrows on links or buttons, no `A · B · C` meta strings, no `Word — fragment` labels.
- Animate only `transform`, `opacity` and (hero name only) `wdth`. **Phase 1 adds no animation and no client JS.** The only script on any page stays the phase 0 andon light. No `<script>` in any new component.
- Every route total JS at most 90 KB gzip. No render-blocking JS.
- Memory limits: `web` 32 MB, `api` 128 MB. Only `web` publishes a port, on `127.0.0.1`.
- Comments explain why, never what. Default to none. Doc comment at most 4 lines, inline at most 2, file header at most 6.
- Commit messages: subject plus one tight paragraph. Commit locally after each task. Never push, never merge; the lead does both.
- Colors: aluminum `#ECEEEC`, gun-metal `#1F2833`, spindle `#8A9299`, signal blue `#4A90E2`, andon green `#2E9E5B`, amber `#E0A21B`, red `#D64541`. Dark mode swaps aluminum and gun-metal by `prefers-color-scheme`; andon colors do not change.
- Type scale in px: 14 / 17 / 21 / 27 / 33 / 52 / 84 / 132. Body 17px, line-height 1.5, measure under 75 characters.

Added for phase 1:

- Andon colors mean machine state only: the state scene, the machine-state and pairing visuals, and the status light. Career bands, buttons and ornaments never use them. Text never sits on an andon-colored fill.
- Signal blue `#4A90E2` is 2.8:1 on aluminum, below AA. In light mode, text and focus use `--accent-ink: #2F6DB5` (4.5:1); signal blue itself is used for link underlines and strokes. In dark mode `--accent-ink` is `#4A90E2` (4.5:1 on gun-metal).
- Spindle is for lines only (2.7:1 on aluminum). Secondary text uses the existing `.muted` mix.
- Scene and visual strokes use `currentColor`, so dark mode needs no second drawing.
- Copy lives in `content/`. Components may hold only the fixed UI strings this plan names (nav labels, button labels, section headings, scene captions).
- Numbered markers appear only on the `/agents` stages, which are a real sequence.
- Every route works with JavaScript disabled; the e2e suite proves it.

## Review Focus

1. Real set, where `work/` and `ask.yaml` are empty: the home page omits the work and ask sections, the nav and hero omit "Work" and "See my work", no `/work/*` page is built, and every remaining route builds. (Tasks 1, 8, 11)
2. Resume content grows past one page: the build fails with "resume.pdf has N pages; it must fit on one US Letter page" instead of shipping a two-page PDF. (Task 6)
3. A current role (`end: null`): the career band runs to the build month, computed from an injected `now`, so the scene is deterministic in tests. (Tasks 3, 4)
4. Long company or case-study titles at 375px: labels wrap; no route overflows horizontally at any of the three widths. (Tasks 4, 11)
5. System dark mode while printing: the PDF is always rendered in the light scheme, and every route passes axe in both schemes. (Tasks 6, 11)

---

## Visual System

The owner called the phase 0 page boring. The fix is not more decoration; it is committing to the brief's two ideas at full strength: type stamped like a machine nameplate, and one signal line that reads as an instrument trace through every scene. Everything else stays quiet: no cards, no shadows, no gradients, no section rules, no background textures.

**Principles.**

1. The name is the plate. The hero name is set at the widest `wdth` (125), weight 700, broken onto two lines (first word, then the rest), as big as the viewport allows. It is the LCP element and the most recognizable still frame.
2. One stroke, one weight. Every scene draws its line in `currentColor` at 2px with round joins. The hero signal is full bleed; later scenes bleed to the right edge, so the line always exits the page on the right.
3. Axes, not rules. The only fine lines are the spindle tick axes under scene frames. Sections are separated by space alone.
4. Text left, instruments right. Text sits in columns 2 to 8; scene frames and visuals take columns 9 to 12 or wider and bleed right.
5. Numbers are tabular everywhere (`font-variant-numeric: tabular-nums`), in the same family. No monospace.

**Layout tokens.**

| Token | <768 | 768 to 1279 | ≥1280 |
| --- | --- | --- | --- |
| Page gutter `--gutter` | 20px | 32px | 48px |
| Column gap | 16px | 24px | 24px |
| Section spacing (top padding) | 64px | 96px | 128px |
| Max content width | 1600px including gutters | | |

Grid: 12 columns always. Below 1024px every block spans all 12; at 1024px and up text blocks use `.col-text` (columns 2 to 8), visuals `.col-visual` (columns 9 to 12), and wide figures `.col-wide` (columns 2 to 12). `.bleed-right` extends a block to the viewport's right edge; `.bleed` to both edges. Bleeds compute against `100cqw` with `body { container-type: inline-size }`, so classic scrollbars never cause horizontal overflow: `margin-right: calc(-1 * (var(--gutter) + max(0px, (100cqw - 1600px) / 2)))`.

**Type roles** (Archivo variable; `font-stretch` maps to `wdth`).

| Class | Size <768 / 768+ / 1280+ | Line height | Weight | Stretch | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- |
| `.t-display` | 52 / 84 / 132 | 0.92 | 700 | 125% | -0.02em | hero name only |
| `.t-title` | 33 / 52 / 84 | 1.0 | 700 | 125% | -0.015em | page `h1` |
| `.t-heading` | 27 / 33 / 33 | 1.1 | 650 | 118% | -0.01em | `h2` |
| `.t-subhead` | 21 / 21 / 21 | 1.25 | 600 | 110% | 0 | `h3`, case-study titles |
| `.t-lead` | 21 / 27 / 27 | 1.35 | 400 | 100% | 0 | tagline, intros, max 30em |
| body | 17 | 1.5 | 400 | 100% | 0 | max 68ch |
| `.t-small` | 14 | 1.45 | 400 | 100% | 0 | dates, captions, axes; tabular |
| `.t-label` | 14 | 1.3 | 500 | 125% | 0.02em | nameplate field labels, sentence case |

**Interactive.** Links: text in `--fg`, underline 2px `var(--color-signal-blue)`, offset 0.22em; hover thickens to 3px. Focus everywhere: `outline: 3px solid var(--accent-ink); outline-offset: 3px`. Buttons are links: height 48px, padding 0 20px, radius 3px, 17px weight 600 stretch 112%; primary is `--fg` fill with `--bg` text, hover fill `--accent-ink`; secondary is a 2px `--fg` border, hover border `--accent-ink`. No transitions.

**Home at 1440, still frame.**

```
 Bogdan Pozderca            Work  Agents  About  Resume          ● API status: ok
 
    Bogdan                                                    (t-display, cols 2-12)
    Pozderca
    Senior software engineer in Chicago                       (t-lead muted)
    I build ... (tagline, t-lead, cols 2-8)
    [See my work] [How I build with agents] [Download resume]
~~~/\/\_/\/\/~~\_/\/\/\/\____/\/\/~~/\/\/\~~~/\/\_/\/\/~~\_/\/\/\  full-bleed signal, 160px
 '   '   '   |   '   '   '   |   '   '   '   |                     spindle tick axis
    What I work on            pillar   pillar   pillar            (3 columns from 768)
    From signal to state      ___‾‾‾‾___‾‾‾‾‾‾‾‾____‾‾‾‾‾‾‾‾‾‾‾‾  step line, bleed right
                              [green ][amb][green     ][red][green ]  16px state strip
                              ■ Running  ■ Idle  ■ Down   caption
    Experience                Company A   Company B   Company C    labels, 2 lanes
                              [██████|███████][████][████████████]  28px bands = links
                              2017  2018  2019 ...           2026  year axis
    How I build with agents   o──●──┬──●──●──○──┬──●──            git graph, bleed right
                                    ├──●──●──○──┤
                                    └──●──●──○──┘
                              1 Task  2 Plan  3 Fan out  4 Review  5 Merge  6 Ship
    Selected work             title / summary / stack      [visual, cols 8-12 bleed]
    Ask about my work         ▸ question   ▸ question   ▸ question  (details)
 ┌─────────────────────────────────────────────────────────┐
 │ •  Model             Serial          Rated      Location  • │   footer nameplate
 │    Bogdan Pozderca   ...             ...        Chicago     │
 │ •  Email  LinkedIn  GitHub  Resume                        • │
 └─────────────────────────────────────────────────────────┘
```

At 375 everything stacks in one column; the name breaks onto its two lines at 52px; the career scene switches to one row per company; the agent graph turns vertical.

---

## File Structure

```
content/{example,real}/
  site.yaml          + nameplate, activities
  experience.yaml    + kind
  agents.yaml        new: /agents copy and the six stages
  work/*.md          + visual, visual_alt, result?
web/
  src/styles/global.css              tokens, type roles, grid, links, focus
  src/layouts/Base.astro             header nav, andon light, footer
  src/layouts/Print.astro            resume print shell
  src/lib/format.ts                  dates, slugs, name split
  src/lib/signal.ts                  seeded signal, state segments, paths
  src/lib/timeline.ts                experience rows to company bands
  src/lib/graph.ts                   agent git-graph geometry
  src/lib/privacy.ts                 phone, ZIP and street detection
  src/lib/resume.ts                  resume grouping
  src/lib/markdown.ts                markdown string to HTML at build time
  src/components/ui/{Button,Section,Prose}.astro
  src/components/scenes/{SignalScene,StateScene,CareerScene,AgentGraph}.astro
  src/components/work/{WorkVisual,WorkFeature}.astro
  src/components/work/visuals/{Briefing,Pairing,MachineState,Pipeline}.astro
  src/components/Nameplate.astro
  src/pages/index.astro about.astro agents.astro 404.astro
  src/pages/work/[slug].astro
  src/pages/print/resume.astro
  scripts/render-resume.mjs          PDF step, run by `npm run build`
  scripts/budget-lib.mjs  check-budget.mjs
  lighthouserc.cjs                   replaces lighthouserc.json
  tests/unit/*.test.ts  tests/e2e/*.spec.ts
  Dockerfile  nginx/default.conf.template
deploy/smoke.sh  deploy/RUNBOOK.md
.github/workflows/ci.yml
```

## Order

Each wave runs in parallel worktrees with disjoint files. Shared sections (Global Constraints, Review Focus, Visual System, Shared Interfaces) travel with every task.

- Wave 1: Tasks 1, 2, 3.
- Wave 2: Tasks 4, 5, 6, 7.
- Wave 3: Tasks 8, 9, 10.
- Wave 4: Tasks 11, 12.

Carried forward from phase 0 (binding):

- `CONTENT_DIR` overrides the content root (default `../content`). Worktrees that lack another wave's content build against `web/tests/fixtures/content`; the lead re-runs both real builds after each merge.
- The preloaded font stays the 70.7 KB Latin subset. The Latin Extended file is phase 3; phase 1 copy must not need it.
- `/resume.pdf` is a dangling redirect target today; Task 6 makes it real and adds the missing `/resume` redirect the spec requires.
- The budget script ignores dynamic chunks and assumes `rel` before `href`; budget and Lighthouse check only the last build in CI. Task 11 fixes all three.

## Shared Interfaces

Content additions (both sets; example copy invented):

```yaml
# site.yaml, added
nameplate: { model: string, serial: string, rated: string, location: string }
activities: [{ id, title: string, org: string, years: string }]   # years e.g. "2014 to 2016"

# experience.yaml, added per row
kind: "role" | "student"      # optional, default "role"; student rows stay off the career scene

# work/<slug>.md front matter, added
visual: "briefing" | "pairing" | "machine-state" | "pipeline"
visual_alt: string
result: string                # optional; omitted when no confirmed number exists

# agents.yaml (new, single object, required in both sets)
title: string
intro: string
guardrail: string             # caption for the hooks rails on /agents
stages: [{ id, title, body }] # exactly 6, in order
practices: [{ id, title, body }]   # at least 1
result: string                # optional
```

Schema exports from `web/src/content/schemas.ts`: existing ones plus `agentsSchema`, and types `Site`, `Nameplate`, `Contact`, `Experience`, `Work`, `Agents` (`z.infer`). Collection `agents` (glob on `agents.yaml`, entry id `agents`).

Library signatures (all pure, no Astro imports):

```ts
// format.ts (Task 1)
formatMonth(m: string): string                          // "2020-06" -> "Jun 2020"
formatRange(start: string, end: string | null): string  // "Jun 2020 to present"
slugify(s: string): string                              // ASCII kebab-case
splitName(name: string): [string, string]               // first word, rest ("" if none)

// signal.ts (Task 3)
type MachineState = "running" | "idle" | "down";
mulberry32(seed: number): () => number
signalSamples(o: { seed: number; count: number; amplitude?: number }): number[]   // in [-amplitude, amplitude], default 0.8
samplesToPath(samples: number[], box: { width: number; height: number }): string // "M0,y L..." to x = width
stateSegments(o: { seed: number; count: number }): { state: MachineState; start: number; end: number }[]
stepPath(segs: ReturnType<typeof stateSegments>, box: { width: number; height: number }): string

// timeline.ts (Task 3)
type Row = { company: string; title: string; start: string; end: string | null; kind?: "role" | "student" };
type CompanyBand = { company: string; slug: string; start: string; end: string;
  startFrac: number; endFrac: number; titles: string[];
  promotions: { month: string; frac: number; title: string }[] };
careerBands(rows: Row[], o: { now: string }): { bands: CompanyBand[]; years: { year: number; frac: number }[] }

// graph.ts (Task 3)
type Pt = { x: number; y: number };
agentGraph(o: { branches: number; stages: number; orientation: "horizontal" | "vertical"; width: number; height: number }): {
  trunk: string; branches: { path: string; commits: Pt[]; review: Pt }[];
  nodes: { kind: "task" | "orchestrator" | "merge" | "done"; x: number; y: number }[];
  stageMarks: { n: number; x: number; y: number }[] }
```

Component props (Astro, props only, no collection reads inside, so the container API can render them):

```ts
Button      { href: string; variant?: "primary" | "secondary"; download?: boolean }   // default slot = label
Section     { id: string; heading: string }                                          // default slot = body
Prose       { html: string }
SignalScene { seed?: number }                                                         // default 2026
StateScene  {}
CareerScene { rows: Row[]; now: string }
AgentGraph  { stages: { id: string; title: string; body: string }[]; variant: "compact" | "full"; guardrail?: string }
Nameplate   { plate: Nameplate; contact: Contact }
WorkVisual  { visual: Work["visual"]; alt: string }
WorkFeature { slug: string; title: string; summary: string; stack: string[]; visual: Work["visual"]; alt: string }
```

Every scene root is `<figure data-scene="signal|state|career|agents|off-piste" data-frame="final">`. Phase 2 hooks onto these attributes.

Routes: `/`, `/about`, `/agents`, `/work/<entry id>`, `/print/resume` (noindex), `/resume.pdf`, `404.html`. Section ids on `/`: `pillars`, `state`, `experience`, `agents`, `work`, `ask`; on `/about`, each company group has `id={slugify(company)}`.

---

### Task 1: Design system and layout

**Files:**
- Modify: `web/src/styles/global.css`, `web/src/layouts/Base.astro`, `web/vitest.config.ts`
- Modify (one line each): `web/src/pages/index.astro`, `web/src/pages/404.astro` (drop `<AndonLight slot="status" />`)
- Create: `web/src/lib/format.ts`, `web/src/components/ui/Button.astro`, `web/src/components/ui/Section.astro`, `web/src/components/ui/Prose.astro`
- Test: `web/tests/unit/format.test.ts`, `web/tests/unit/ui.test.ts`, `web/tests/e2e/layout.spec.ts`

**Interfaces:**
- Consumes: phase 0 `Base.astro`, `AndonLight.astro`, collections `site` and `work`.
- Produces: everything in Visual System as CSS (`.t-*`, `.col-text`, `.col-visual`, `.col-wide`, `.bleed`, `.bleed-right`, `.tnum`, `.muted`, `--accent-ink`, `--gutter`); `format.ts`; `Button`, `Section`, `Prose`; `Base.astro` props `{ title: string; description: string; noindex?: boolean }` rendering the header nav and the andon light itself (the `status` slot is removed), `<main id="main">` and a `<footer>` that Task 5 fills.

- [ ] **Step 1: Write failing unit tests.** `format.test.ts`:

```ts
it("formats a month", () => expect(formatMonth("2020-06")).toBe("Jun 2020"));
it("formats an open range", () => expect(formatRange("2023-03", null)).toBe("Mar 2023 to present"));
it("formats a closed range", () => expect(formatRange("2019-08", "2021-05")).toBe("Aug 2019 to May 2021"));
it("slugifies punctuation and ampersands", () =>
  expect(slugify("Acme: Tools & Dies, Inc.")).toBe("acme-tools-dies-inc"));
it("splits a name into first word and rest", () =>
  expect(splitName("Ada King Lovelace")).toEqual(["Ada", "King Lovelace"]));
it("keeps a one-word name whole", () => expect(splitName("Prince")).toEqual(["Prince", ""]));
```

`ui.test.ts`, rendering with Astro's container API (`vitest.config.ts` switches to `getViteConfig` from `astro/config`; check the current API in Context7):

```ts
it("renders a primary button as a link with no arrow", async () => {
  const html = await c.renderToString(Button, { props: { href: "/agents" }, slots: { default: "How I build with agents" } });
  expect(html).toContain('href="/agents"');
  expect(html).toMatch(/class="[^"]*btn-primary/);
  expect(html).not.toMatch(/→|&rarr;|&#8594;/);
});
it("adds download when asked", async () => expect(await renderButton({ href: "/resume.pdf", download: true })).toMatch(/\sdownload/));
it("renders a section labelled by its h2", async () => {
  const html = await c.renderToString(Section, { props: { id: "work", heading: "Selected work" } });
  expect(html).toContain('aria-labelledby="work"');
  expect(html).toMatch(/<h2[^>]*id="work"[^>]*>Selected work<\/h2>/);
});
it("wraps prose html in .prose", async () =>
  expect(await c.renderToString(Prose, { props: { html: "<p>x</p>" } })).toMatch(/class="[^"]*prose[^"]*"[^>]*><p>x<\/p>/));
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/format.test.ts tests/unit/ui.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement `format.ts` and the three components.** `slugify`: NFKD, strip diacritics, lowercase, non-alphanumerics to single `-`, trim `-`. `Section` renders `<section id={id}-section aria-labelledby={id}>` with `<h2 id={id} class="t-heading">` inside the text column, then the slot. `Prose` sets `.prose` styles in `global.css`: paragraphs max 68ch with 1em spacing, `h2` uses `.t-heading` values with 2em top margin, `h3` `.t-subhead`, lists with 1.25em indent.
- [ ] **Step 4:** Run the Step 2 command. Expected: 10 passed.
- [ ] **Step 5: Tokens and roles in `global.css`.** Transcribe Visual System exactly: layout tokens per breakpoint, the type role table, links, focus, buttons, grid helpers, `body { container-type: inline-size }`, `.tnum`, `--accent-ink` light `#2F6DB5` / dark `#4A90E2`. Add `@media (prefers-reduced-motion: reduce)` forcing `animation: none` and `transition: none` on everything. Remove the footer's `border-t` rule style use.
- [ ] **Step 6: `Base.astro`.** Header row: site name (14px weight 700 stretch 125%, link to `/`) left; `<nav aria-label="Main">` with "Work" (`/#work`, rendered only when at least one `work` entry is `featured`), "Agents" (`/agents`), "About" (`/about`), "Resume" (`/resume.pdf`); `aria-current="page"` on the active one; `AndonLight` right. Below 768 the nav wraps to its own row under the name. Optional `noindex` adds `<meta name="robots" content="noindex">`. Keep every phase 0 head tag. Footer: keep the three phase 0 contact links for now (Task 5 replaces them) without the top border.
- [ ] **Step 7: Write `layout.spec.ts`:**

```ts
test("main nav links every page", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, href] of [["Work", "/#work"], ["Agents", "/agents"], ["About", "/about"], ["Resume", "/resume.pdf"]])
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
});
test("light paints aluminum and dark paints gun-metal", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(236, 238, 236)");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(31, 40, 51)");
});
test("keyboard focus is visible", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  const o = await page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return [s.outlineStyle, parseFloat(s.outlineWidth)]; });
  expect(o[0]).toBe("solid"); expect(o[1]).toBeGreaterThanOrEqual(3);
});
test("no horizontal overflow on / and the 404", async ({ page }) => { /* both paths, scrollWidth <= innerWidth */ });
test("the andon light sits in the header on every page", async ({ page }) => {
  for (const p of ["/", "/no-such-page"]) { await page.goto(p); await expect(page.locator("header [data-andon]")).toHaveCount(1); }
});
```

- [ ] **Step 8:** Run `cd web && npm run check && npm test && npx playwright test tests/e2e/layout.spec.ts tests/e2e/home.spec.ts tests/e2e/andon.spec.ts`. Expected: check 0 errors; unit all pass; e2e all pass (layout 15 passed across 3 widths, phase 0 specs unchanged).
- [ ] **Step 9:** Run `npm run budget`. Expected: `home JS total` unchanged from phase 0 (about 1.1 KB), under 90 KB.
- [ ] **Step 10:** Commit: `Add phase 1 type, grid and layout system`.

### Task 2: Content schema extensions and both content sets

**Files:**
- Modify: `web/src/content/schemas.ts`, `web/src/content.config.ts`
- Modify/Create: `content/example/**` (worker), `content/real/**` (lead step), `web/tests/fixtures/content/**`
- Test: `web/tests/unit/schemas.test.ts`

**Interfaces:**
- Consumes: phase 0 schemas and collections.
- Produces: Shared Interfaces content shapes, `agentsSchema`, the `agents` collection, exported types.

- [ ] **Step 1: Write failing tests** in `schemas.test.ts` (extend `validSite` and a `validWork` and `validAgents` fixture in the file):

```ts
it("rejects a site entry without a nameplate", () => {
  const { nameplate, ...rest } = validSite;
  expect(siteSchema.safeParse(rest).error!.issues[0].path).toEqual(["nameplate"]);
});
it("defaults an experience row's kind to role", () =>
  expect(experienceSchema.parse(validRole).kind).toBe("role"));
it("rejects an unknown work visual", () =>
  expect(workSchema.safeParse({ ...validWork, visual: "hologram" }).success).toBe(false));
it("requires exactly six agent stages", () => {
  expect(agentsSchema.safeParse({ ...validAgents, stages: validAgents.stages.slice(0, 5) }).success).toBe(false);
  expect(agentsSchema.safeParse(validAgents).success).toBe(true);
});
it("accepts a work entry without a result", () =>
  expect(workSchema.safeParse({ ...validWork, result: undefined }).success).toBe(true));
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/schemas.test.ts`. Expected: FAIL, `agentsSchema` not exported.
- [ ] **Step 3:** Extend `schemas.ts` per Shared Interfaces; export the types. Add the `agents` collection to `content.config.ts` (glob `agents.yaml`, like `site`).
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass, including the five new tests.
- [ ] **Step 5: Fixtures.** Update `web/tests/fixtures/content/{example,real}` to the new shape: add `nameplate`, `activities`, `agents.yaml` with six stages, `visual` and `visual_alt` on both fixture work files.
- [ ] **Step 6: Example set (worker).** Invented and generic, realistic lengths:
  - `site.yaml`: `nameplate` with the four field values from the brief section "7. Footer nameplate" (identity, kept by the phase 0 ruling); two invented `activities`.
  - `experience.yaml`: add one invented `kind: student` row (a university lab, 2016-09 to 2018-05). Company names stay obviously fictional.
  - `work/*.md`: `factory-briefing-agent` gets `visual: briefing`, `self-serve-install` gets `pairing`, `platform-upgrades` gets `pipeline`; each a one-sentence `visual_alt` describing the drawing; give one of them a `result`.
  - `agents.yaml`: invented copy about running a small team of coding agents. Title "How I build with agents"; intro 40 to 60 words; `guardrail` one sentence; six stages in this order with these titles: "Task", "Plan", "Fan out", "Review", "Merge", "Ship", each body one sentence of 15 to 25 words; five practices of 20 to 40 words each; no `result`.
- [ ] **Step 7: Real set (lead step; the worker skips it).** From the brief: `nameplate` from "7. Footer nameplate"; `activities` from the 2024 resume's activities; `kind: student` on the university-lab rows; `agents.yaml` from the section "Case study 2: How I build with agents", rewritten to six stages with the same titles as the example set and practices from its workflow list, with no `result` (unconfirmed numbers are omitted). Add "real agents.yaml copy needs owner review" to `.handoff/open-items.md`.
- [ ] **Step 8: Verify.** From `web/`, run each and expect exit 0:
  - `CONTENT_SET=example npm run build`
  - `CONTENT_SET=real npm run build` (lead runs this after Step 7)
  - `CONTENT_DIR=tests/fixtures/content CONTENT_SET=real npm run build`
  - Then delete `stages[5]` from a temp copy of the fixture set and build with `CONTENT_DIR` pointing at it. Expected: build fails naming `agents` and `stages`.
  - From the repo root, lead runs `grep -rniE -f .handoff/banned-terms.txt content web/tests/fixtures`. Expected: no output.
- [ ] **Step 9:** Commit: `Extend content schema for phase 1 pages`.

### Task 3: Scene geometry library

**Files:**
- Create: `web/src/lib/signal.ts`, `web/src/lib/timeline.ts`, `web/src/lib/graph.ts`
- Test: `web/tests/unit/signal.test.ts`, `web/tests/unit/timeline.test.ts`, `web/tests/unit/graph.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: the `signal.ts`, `timeline.ts` and `graph.ts` signatures in Shared Interfaces. Phase 2 drives canvas and motion from these, so outputs are deterministic for a seed.

- [ ] **Step 1: Write failing tests.**

`signal.test.ts`:

```ts
it("is deterministic per seed", () => expect(signalSamples({ seed: 7, count: 50 })).toEqual(signalSamples({ seed: 7, count: 50 })));
it("differs across seeds", () => expect(signalSamples({ seed: 7, count: 50 })).not.toEqual(signalSamples({ seed: 8, count: 50 })));
it("stays within the amplitude", () => signalSamples({ seed: 1, count: 500, amplitude: 0.5 }).forEach(v => expect(Math.abs(v)).toBeLessThanOrEqual(0.5)));
it("draws a path across the full width", () => {
  const d = samplesToPath(signalSamples({ seed: 1, count: 10 }), { width: 1600, height: 160 });
  expect(d.startsWith("M0,")).toBe(true);
  expect(d.match(/[ML]/g)).toHaveLength(10);
  expect(d).toMatch(/L1600,[\d.]+$/);
});
it("state segments tile 0 to 1 and include every state", () => {
  const s = stateSegments({ seed: 7, count: 24 });
  expect(s[0].start).toBe(0); expect(s.at(-1)!.end).toBe(1);
  s.slice(1).forEach((seg, i) => expect(seg.start).toBe(s[i].end));
  expect(new Set(s.map(x => x.state))).toEqual(new Set(["running", "idle", "down"]));
});
it("step path puts running high, idle middle, down low", () => {
  const d = stepPath([{ state: "running", start: 0, end: 0.5 }, { state: "down", start: 0.5, end: 1 }], { width: 100, height: 100 });
  expect(d).toBe("M0,20 L50,20 L50,85 L100,85");
});
```

Rule: running at 20% of height, idle 50%, down 85%. Segments merge adjacent equal states; each state appears at least once (force the last differing segment if the seed omits one); running covers at least half the width.

`timeline.test.ts`, with invented rows (Acme twice with a promotion, a student row, Globex current):

```ts
it("groups consecutive rows of a company into one band with promotion ticks", ...); // Acme: titles ["Engineer","Senior engineer"], promotions [{ month: "2020-06", title: "Senior engineer" }]
it("leaves student rows off the scene", ...);
it("ends a current role at now", ...);          // now "2026-12": Globex end "2026-12", endFrac 1
it("starts the axis in January of the first year", ...); // first start "2018-05", now "2026-12": startFrac toBeCloseTo(4 / 107)
it("lists one year tick per January within the axis", ...); // years 2018..2026, fracs ascending in [0,1]
it("splits a company left and rejoined into two bands", ...);
```

`graph.test.ts`:

```ts
it.each(["horizontal", "vertical"] as const)("keeps every point inside the box (%s)", ...);
it("draws one path per branch with commits and a review dot", ...); // branches 3 -> 3 entries, commits.length >= 2
it("places one mark per stage in order along the trunk", ...);      // stages 6, x ascending (horizontal) / y ascending (vertical)
it("runs the trunk edge to edge", ...);                             // horizontal d starts "M0," and ends at x = width
it("has one orchestrator, one task, one merge and one done node", ...);
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/signal.test.ts tests/unit/timeline.test.ts tests/unit/graph.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Samples: sum of two sines (periods 1/9 and 1/23 of the width, random phases) plus white noise from `mulberry32`, scaled into the amplitude. Paths round to one decimal. `careerBands` sorts rows by start, merges consecutive same-company rows whose gap is at most one month, axis from January of the first band's year to `now`. `agentGraph` horizontal layout: task node at 4% of width, orchestrator at 14%, fan-out over the next 6%, three lanes at 25%, 50%, 75% of height with the trunk on the 50% lane, two commits per branch, review dot at 70%, merge at 80%, done at 94%, trunk continuing to the edge; vertical swaps axes. Stage marks at the x of task, orchestrator, fan-out, first review, merge, done.
- [ ] **Step 4:** Run the Step 2 command. Expected: all pass (17 tests).
- [ ] **Step 5:** Run `npm run check`. Expected: 0 errors.
- [ ] **Step 6:** Commit: `Add deterministic geometry for scene still frames`.

### Task 4: Scene still frames

**Files:**
- Create: `web/src/components/scenes/SignalScene.astro`, `StateScene.astro`, `CareerScene.astro`, `AgentGraph.astro`
- Test: `web/tests/unit/scenes.test.ts`

**Interfaces:**
- Consumes: `signal.ts`, `timeline.ts`, `graph.ts` (Task 3); `format.ts`, CSS roles and bleeds (Task 1); `Row` shape (Task 2 adds `kind`).
- Produces: the four components with the props in Shared Interfaces and `data-scene` roots. Pages in wave 3 place them; components set their own internal layout but not their section or column placement.

- [ ] **Step 1: Write failing tests** with the container API:

```ts
it("signal scene is a decorative final frame", async () => {
  const html = await render(SignalScene, {});
  expect(html).toMatch(/<figure[^>]*data-scene="signal"[^>]*data-frame="final"/);
  expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  expect(html).toMatch(/<path[^>]*d="M0,/);
});
it("state scene labels every state in text", async () => {
  const html = await render(StateScene, {});
  for (const l of ["Running", "Idle", "Down"]) expect(html).toContain(`>${l}<`);
  expect(html).toContain("A machine's current, read as running, idle or down.");
});
it("career scene links each company band to its about anchor", async () => {
  const html = await render(CareerScene, { rows, now: "2026-12" });
  expect(html).toContain('href="/about#acme-tools"');
  expect(html).not.toContain("Example University Lab");   // student row
  expect(html).toMatch(/Acme Tools, (May|Jun) 2018 to/);  // accessible name carries the range
});
it("compact agent graph lists six stage titles without bodies", async () => {
  const html = await render(AgentGraph, { stages, variant: "compact" });
  expect(html.match(/<li[\s>]/g)).toHaveLength(6);
  expect(html).not.toContain(stages[0].body);
  expect(html.match(/data-branch=/g)!.length).toBeGreaterThanOrEqual(3);
});
it("full agent graph adds bodies and the guardrail caption", ...);
it("no scene ships a script", async () => { for (const html of all) expect(html).not.toContain("<script"); });
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/scenes.test.ts`. Expected: FAIL, components not found.
- [ ] **Step 3: Implement**, values to transcribe:
  - **SignalScene**: root also has `.bleed`. SVG `viewBox="0 0 1600 160" preserveAspectRatio="none"`, height 160px from 768, 96px below; path from `signalSamples({ seed, count: 320 })`, stroke `currentColor` 2px, `vector-effect: non-scaling-stroke`, round joins, no fill. Tick axis below: 33 ticks every 50 units, 1px spindle, every fourth tick 8px tall, others 4px.
  - **StateScene**: root `.bleed-right`. SVG `viewBox="0 0 1600 120"` with `stepPath(stateSegments({ seed: 7, count: 24 }))`, same stroke rules. Under it a 16px strip of `<span>`s with `flex-basis` as each segment's percentage, filled with the andon color for its state. Legend `<ul>`: 12px square swatch plus label "Running", "Idle", "Down" in `.t-small`. `<figcaption class="t-small muted">A machine's current, read as running, idle or down.</figcaption>`.
  - **CareerScene**: HTML and CSS, not SVG, so labels never scale. From 1024: one strip, 28px bands filled `--fg`, each band an `<a href="/about#{slug}">` positioned by percent with 2px left inset so neighbors separate; company label above the band start in `.t-small` weight 600 stretch 112%, alternating between two 21px label lanes by band index; promotion ticks 2px wide, 10px tall, `--fg`, standing on the band's top edge; year axis under the strip in `.t-small .tnum .muted`. Below 1024: an `<ol>` with one row per band: label line "Company, range" then a 12px track with the band positioned by percent and promotions as 2px `--bg` notches. Both layouts are in the HTML; CSS shows one. Each link's accessible name is "Company, {formatRange(start, end or null when current)}" via visually hidden text.
  - **AgentGraph**: two SVGs, horizontal `viewBox="0 0 1200 360"` from 768 and vertical `viewBox="0 0 360 900"` below; `agentGraph({ branches: 3, stages: 6, ... })`. Strokes 2px `currentColor`; commits r5 filled; review dots r7 filled `--bg` with 2px stroke; orchestrator r10 filled; merge r7 filled; task and done r5 rings. Stage numbers 1 to 6 at `stageMarks` as SVG text, 22 units, weight 600, tabular. Each branch path has `data-branch`. Below: `<ol>` of stages; compact shows titles only in a 3 by 2 grid from 768; full shows title (`.t-subhead`) and body, and adds two 2px spindle rails above and below the graph plus `<figcaption>` with `guardrail`. The graph SVGs are `aria-hidden`; the list carries the content.
- [ ] **Step 4:** Run `cd web && npm test -- tests/unit/scenes.test.ts && npm run check`. Expected: 6 passed; 0 errors.
- [ ] **Step 5:** Commit: `Add still frames for the four home scenes`.

### Task 5: Footer nameplate

**Files:**
- Create: `web/src/components/Nameplate.astro`
- Modify: `web/src/layouts/Base.astro` (footer only)
- Test: `web/tests/unit/nameplate.test.ts`, `web/tests/e2e/footer.spec.ts`

**Interfaces:**
- Consumes: `Nameplate`, `Contact` types and `site.nameplate` (Task 2); Base footer and `.t-label` (Task 1).
- Produces: `Nameplate { plate, contact }`; Base renders it in `<footer>` on every page. Phase 3 adds the egg counter under it.

- [ ] **Step 1: Write failing tests.** `nameplate.test.ts`:

```ts
it("sets the four plate fields as a description list", async () => {
  const html = await render(Nameplate, { plate, contact });
  for (const [dt, dd] of [["Model", plate.model], ["Serial", plate.serial], ["Rated", plate.rated], ["Location", plate.location]])
    expect(html).toMatch(new RegExp(`<dt[^>]*>${dt}</dt>\\s*<dd[^>]*>${dd}</dd>`));
});
it("links email, LinkedIn, GitHub and the resume without arrows", async () => {
  const html = await render(Nameplate, { plate, contact });
  expect(html).toContain(`href="mailto:${contact.email}"`);
  expect(html).toContain('href="/resume.pdf"');
  expect(html).not.toMatch(/→|&rarr;/);
});
it("is headed Contact", async () => expect(await render(Nameplate, { plate, contact })).toMatch(/<h2[^>]*>Contact<\/h2>/));
```

`footer.spec.ts`: on `/` and `/no-such-page`, `footer [data-nameplate]` is visible and contains `site.nameplate.model` read from the content YAML; the four links resolve (`mailto:`, LinkedIn URL, GitHub URL, `/resume.pdf`).

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/nameplate.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `<section data-nameplate aria-labelledby="contact">` with a visually hidden `h2` "Contact". The plate: `.col-wide` from 1024, 2px `--fg` border, radius 10px, padding 32px (20px below 768), four rivets as 8px circles in spindle, 12px from each corner (`aria-hidden`). Inside, a `<dl>` in four columns from 768, two below: `dt` in `.t-label .muted`, `dd` 21px weight 700 stretch 125%. Under it, inside the plate, the links "Email", "LinkedIn", "GitHub", "Resume" in a row with 32px gaps. Footer top margin 128px from 1280, 96px from 768, 64px below. Remove the phase 0 footer list.
- [ ] **Step 4:** Run `cd web && npm test -- tests/unit/nameplate.test.ts && npx playwright test tests/e2e/footer.spec.ts tests/e2e/layout.spec.ts`. Expected: 3 unit passed; footer 6 passed and layout 15 passed.
- [ ] **Step 5:** Commit: `Set the footer contact as a machine nameplate`.

### Task 6: Resume print route and PDF pipeline

**Files:**
- Create: `web/src/pages/print/resume.astro`, `web/src/layouts/Print.astro`, `web/src/lib/privacy.ts`, `web/src/lib/resume.ts`, `web/scripts/render-resume.mjs`
- Modify: `web/package.json`, `web/package-lock.json` (devDependency `pdf-lib`; `build` script), `web/Dockerfile`, `web/nginx/default.conf.template`, `deploy/smoke.sh`
- Delete: `Bogdan-Pozderca-Resume.pdf` (repo root)
- Test: `web/tests/unit/privacy.test.ts`, `web/tests/unit/resume.test.ts`, `web/tests/e2e/resume.spec.ts`

**Interfaces:**
- Consumes: collections and types (Task 2), `format.ts` and tokens (Task 1).
- Produces: `/print/resume` (noindex), `dist/resume.pdf` from every `npm run build`; `findPrivateData(text: string): string[]` and `groupByCompany(rows: Experience[]): { company: string; location: string; roles: { title: string; start: string; end: string | null; summary?: string }[] }[]` (newest company first, roles newest first, consecutive same-company rows grouped).

- [ ] **Step 1: Write failing unit tests.** `privacy.test.ts`:

```ts
it.each(["(312) 555-0187", "312.555.0187", "+1 312 555 0187"])("finds the phone in %s", (t) => expect(findPrivateData(t)).toHaveLength(1));
it("finds a ZIP code", () => expect(findPrivateData("Springfield, IL 12345")).toEqual(["12345"]));
it("finds a street address", () => expect(findPrivateData("123 Main Street")).toHaveLength(1));
it("ignores dates, emails and URLs", () =>
  expect(findPrivateData("Jan 2018 to May 2022 hello@example.com github.com/example-user 2014 to 2016")).toEqual([]));
```

Patterns: phone `(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}`; ZIP `\b\d{5}(-\d{4})?\b`; street `\b\d{1,5}\s+\w+(\s\w+)?\s+(Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct)\b` case-insensitive. `privacy.ts` uses only erasable TypeScript, because `render-resume.mjs` imports it through Node 24's type stripping.

`resume.test.ts`: groups consecutive same-company rows; orders companies newest first; keeps each role's summary; a company left and rejoined yields two groups.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/privacy.test.ts tests/unit/resume.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both modules. Run the Step 2 command. Expected: all pass.
- [ ] **Step 4: Write failing e2e** `resume.spec.ts`:

```ts
test("sections follow the 2024 order", async ({ page }) => {
  await page.goto("/print/resume");
  await expect(page.locator("h2")).toHaveText(["Education", "Experience", "Projects", "Skills", "Activities"]);
});
test("fits one US Letter page", async ({ page }) => {
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  await page.setViewportSize({ width: 816, height: 1056 });
  await page.goto("/print/resume");
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1056);
});
test("carries no phone, street or ZIP", async ({ page }) => {
  await page.goto("/print/resume");
  expect(findPrivateData(await page.locator("body").innerText())).toEqual([]);
});
test("is noindex and names the owner and contacts", ...);   // meta robots noindex; site.name, email, github URL present
test("resume.pdf is a one-page PDF", async ({ request }) => {
  const r = await request.get("/resume.pdf");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  expect((await PDFDocument.load(await r.body())).getPageCount()).toBe(1);
});
```

- [ ] **Step 5:** Run `cd web && npx playwright test tests/e2e/resume.spec.ts --project=w1440`. Expected: FAIL (404 on `/print/resume`).
- [ ] **Step 6: Print route.** `Print.astro`: own minimal shell (global tokens and the Archivo `Font`, no header, footer or andon), `@page { size: Letter; margin: 0.5in }`, always light colors regardless of scheme, `<meta name="robots" content="noindex">`. Values: name 24pt weight 700 stretch 125%; contact line 9pt (role and location, email, LinkedIn, GitHub, separated by 1.5em gaps, no dots); section `h2` 10.5pt weight 700 stretch 125% with a 1.5pt `#4A90E2` rule under it and 10pt space above; body 9.5pt line-height 1.32; dates right-aligned `.tnum`. Order: education, experience (`groupByCompany`, company line bold with location, each title with its range, summaries where present), projects, skills ("Group: a, b, c" per line), activities. No phone, no street, no ZIP; GitHub links are whatever `site.contact.github` says.
- [ ] **Step 7: `scripts/render-resume.mjs`.** Serve `dist/` with `node:http` on an ephemeral port; launch Playwright Chromium; `emulateMedia({ media: "print", colorScheme: "light" })`; open `/print/resume`; await `document.fonts.ready`; `page.pdf({ preferCSSPageSize: true, printBackground: true })`; run `findPrivateData` on the page text and exit 1 listing matches; load with pdf-lib and exit 1 with `resume.pdf has N pages; it must fit on one US Letter page` unless N is 1; write `dist/resume.pdf`; print `resume.pdf: 1 page, <KB> KB`. `package.json`: `"build": "ASTRO_TELEMETRY_DISABLED=1 astro build && node scripts/render-resume.mjs"`.
- [ ] **Step 8:** Run `cd web && npm run build && npx playwright test tests/e2e/resume.spec.ts`. Expected: build prints `resume.pdf: 1 page`; 15 passed.
- [ ] **Step 9: Overflow guard.** Copy `tests/fixtures/content` to a temp dir, add 25 invented experience rows with summaries to its `example/experience.yaml`, run `CONTENT_DIR=<tmp> CONTENT_SET=example npm run build`. Expected: exit 1 with `resume.pdf has 2 pages; it must fit on one US Letter page` (or more pages).
- [ ] **Step 10: Write the failing smoke checks first.** Add to `deploy/smoke.sh`: `/resume.pdf` is 200 with `content-type: application/pdf`; `/resume` is 301 with `Location` ending `/resume.pdf`. Run it against the published phase 0 images (tag = full SHA from `git rev-parse 48236a4`): `IMAGE_TAG=<sha> WEB_PORT=8081 SITE_ENV=local docker compose -f deploy/site.compose.yml up -d --wait && deploy/smoke.sh http://127.0.0.1:8081`. Expected: `FAIL /resume.pdf is not 200`. Bring it down.
- [ ] **Step 11: Image and nginx.** `web/Dockerfile` build stage moves to `node:24-bookworm-slim` and runs `npx playwright install --with-deps --only-shell chromium` after `npm ci` (check the flag in Context7), so the layer caches with the lockfile; the final stage stays `nginxinc/nginx-unprivileged:alpine` and copies only `dist/`. nginx: `location = /resume { return 301 /resume.pdf; }`.
- [ ] **Step 12:** Build both images from the working tree with `CONTENT_SET=example` as `ghcr.io/bogderp/site-{web,api}:local` and rerun the Step 10 command with `IMAGE_TAG=local`. Expected: every line `ok`, including the two new ones. Report the final image size (expected within 2 MB of phase 0's) and `docker stats --no-stream` web memory (under 20 MB). Then `docker compose -f deploy/site.compose.yml down`.
- [ ] **Step 13:** Delete the root `Bogdan-Pozderca-Resume.pdf`. Run `cd web && npm run check && npm test`. Expected: 0 errors, all pass.
- [ ] **Step 14:** Commit: `Generate the one-page resume PDF at build time`.

### Task 7: Work pages and case-study visuals

**Files:**
- Create: `web/src/pages/work/[slug].astro`, `web/src/components/work/WorkVisual.astro`, `web/src/components/work/WorkFeature.astro`, `web/src/components/work/visuals/Briefing.astro`, `Pairing.astro`, `MachineState.astro`, `Pipeline.astro`
- Test: `web/tests/unit/work.test.ts`, `web/tests/e2e/work.spec.ts`

**Interfaces:**
- Consumes: `work` collection and `Work` type (Task 2); `stateSegments` (Task 3); `Base`, `Button`, `Prose`, roles (Task 1).
- Produces: `/work/<entry id>` for every work entry; `WorkVisual { visual, alt }`; `WorkFeature { slug, title, summary, stack, visual, alt }` used by the home page.

- [ ] **Step 1: Write failing unit tests** (`work.test.ts`, container API):

```ts
it.each(["briefing", "pairing", "machine-state", "pipeline"] as const)("draws the %s visual as a labelled image", async (visual) => {
  const html = await render(WorkVisual, { visual, alt: "A drawing" });
  expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="A drawing"/);
});
it("feature links its title to the work page", async () => {
  const html = await render(WorkFeature, feature);
  expect(html).toMatch(/<h3[^>]*>\s*<a href="\/work\/factory-briefing-agent">/);
  expect(html).toContain("Python, TypeScript");
});
it("only the state visuals use andon colors", async () => {
  for (const v of ["briefing", "pipeline"]) expect(await render(WorkVisual, { visual: v, alt: "x" })).not.toMatch(/andon|#2e9e5b|#e0a21b|#d64541/i);
});
```

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/work.test.ts`. Expected: FAIL.
- [ ] **Step 3: Visuals**, each `viewBox="0 0 480 360"`, strokes 2px `currentColor`, fills `currentColor` at opacity 0.28 unless noted:
  - **Briefing**: document rect x24 y24 w432 h312 rx8 stroked; heading bar x56 y56 w200 h14 solid; three paragraph blocks from y100, each three bars h8 widths 368, 352, 260 with 14 between bars and 26 between blocks; after each block's last bar a 28 by 14 rx3 citation chip stroked in `--accent-ink`.
  - **Pairing**: gateway rect x40 y120 w140 h120 rx10 stroked with three r5 LEDs along its bottom, the last filled andon green; browser rect x300 y80 w140 h200 rx8 with a top bar line at y104; dashed arc (6 6) from gateway to browser; r22 circle with a check mark centered in the browser.
  - **MachineState**: machine rect x160 y60 w160 h120 rx8 stroked with an r10 lamp at its top-right filled andon green; under it a 24-tall strip from x40 to x440 at y220 drawn from `stateSegments({ seed: 11, count: 16 })` in andon colors; a 9-tick spindle axis under the strip.
  - **Pipeline**: five lanes at y 60 + i·56: a 120-wide label bar, an old-version block (stroked only, 64 by 28), a connector line, and a new-version block (solid, 64 by 28); every lane shows the new block, the final state.
- [ ] **Step 4: `WorkFeature`**: a row; from 1024, text in columns 2 to 6 (`h3.t-subhead` linked title, summary, stack joined ", " in `.t-small .muted`) and the visual in columns 8 to 12 with `.bleed-right`, max height 360px; below 1024, the visual follows the text at max width 480px. **`[slug].astro`**: `getStaticPaths` over all work entries sorted by `order`; `h1.t-title` title (columns 2 to 9), summary `.t-lead` (2 to 8), stack `.t-small`; body via the entry's rendered Markdown inside `Prose` in columns 2 to 7; from 1024 the visual sits in columns 8 to 12 with `position: sticky; top: 96px` and `.bleed-right` (CSS only); below 1024 it follows the summary. After the body: `result` as `.t-lead` when present, then a "Next case study" link to the next entry by order (wrapping to the first) and "Back to all work" to `/#work`. Title tag `{title}, {site.name}`.
- [ ] **Step 5:** Run the Step 2 command. Expected: 6 passed.
- [ ] **Step 6: Write `work.spec.ts`**, reading front matter from `content/<set>/work/*.md` with the `yaml` package:

```ts
for (const w of works) {
  test(`${w.id} page shows title, visual, stack and body headings`, async ({ page }) => {
    await page.goto(`/work/${w.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(w.title);
    await expect(page.getByRole("img", { name: w.visual_alt })).toBeVisible();
    await expect(page.getByText(w.stack.join(", "))).toBeVisible();
    for (const h of w.h2s) await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
    await expect(page.getByRole("link", { name: "Next case study" })).toBeVisible();
  });
}
test("no work page overflows horizontally", ...);
test("axe finds no violations on a work page in light and dark", ...);
```

- [ ] **Step 7:** Run `cd web && npx playwright test tests/e2e/work.spec.ts && npm run check`. Expected: all passed (5 tests × 3 widths = 15); 0 errors.
- [ ] **Step 8:** Commit: `Add case-study pages and their vector visuals`.

### Task 8: Home page

**Files:**
- Modify: `web/src/pages/index.astro`
- Test: `web/tests/e2e/home.spec.ts` (rewrite; its 404 test moves to Task 10)

**Interfaces:**
- Consumes: `Base`, `Button`, `Section`, `format.splitName` (Task 1); collections incl. `agents` (Task 2); all four scenes (Task 4); `WorkFeature` (Task 7); `Nameplate` via Base (Task 5).
- Produces: `/` with section ids `pillars`, `state`, `experience`, `agents`, `work`, `ask`.

- [ ] **Step 1: Write failing e2e** in `home.spec.ts` (keep the phase 0 origin, overflow, axe light and dark, and render-blocking tests; delete the 404 test):

```ts
test("the name is a two-line expanded plate", async ({ page }, info) => {
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText(site.name);
  await expect(h1.locator("span")).toHaveCount(2);
  const s = await h1.evaluate(e => [getComputedStyle(e).fontStretch, getComputedStyle(e).fontSize]);
  expect(s[0]).toBe("125%");
  expect(s[1]).toBe({ w375: "52px", w768: "84px", w1440: "132px" }[info.project.name]);
});
test("hero offers work, agents and the resume", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "See my work" })).toHaveAttribute("href", "#work");
  await expect(page.getByRole("link", { name: "How I build with agents" }).first()).toHaveAttribute("href", "/agents");
  await expect(page.getByRole("link", { name: "Download resume" })).toHaveAttribute("href", "/resume.pdf");
});
test("scenes appear in story order", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator("[data-scene]").evaluateAll(els => els.map(e => e.getAttribute("data-scene"))))
    .toEqual(["signal", "state", "career", "agents"]);
});
test("pillars, featured work and experience come from content", ...);  // every pillar title; featured titles in order; every non-student company as a link to /about#slug
test("suggested questions open without JavaScript", ...);              // javaScriptEnabled false; click first <summary>; its answer becomes visible
```

- [ ] **Step 2:** Run `cd web && npx playwright test tests/e2e/home.spec.ts`. Expected: FAIL (one `span` count, no scenes).
- [ ] **Step 3: Implement** in this order, using `Section` for every block after the hero:
  - Hero (no `Section`): `h1.t-display` with `splitName` as two block `span`s separated by a space, columns 2 to 12; `{role} in {location}` as `.t-lead .muted`; tagline `.t-lead` in `.col-text`; buttons "See my work" (primary, `#work`, only when featured work exists), "How I build with agents" (secondary, `/agents`), "Download resume" (secondary, `/resume.pdf`, `download`), 12px apart, wrapping. 64px under the buttons, `SignalScene`. The name's two lines are forced breaks so the fallback font cannot reflow them.
  - `pillars`, heading "What I work on": the three pillars as an `<ul>` of three columns from 768, each `h3.t-subhead` plus body.
  - `state`, heading "From signal to state": `StateScene` in `.col-wide`.
  - `experience`, heading "Experience": `CareerScene` with all experience rows and `now` = the build month.
  - `agents`, heading "How I build with agents": `AgentGraph` compact with the six stages, then a text link "Read how I build with agents" to `/agents`.
  - `work`, heading "Selected work": one `WorkFeature` per featured entry by `order`, 96px apart; the whole section is absent when none is featured.
  - `ask`, heading "Ask about my work": `<p class="muted">Common questions, answered by me.</p>` and one `<details>` per `ask` row (`<summary>` question in `.t-subhead`, answer body); absent when `ask` is empty.
- [ ] **Step 4:** Run `cd web && npx playwright test tests/e2e/home.spec.ts tests/e2e/andon.spec.ts && npm run budget && npm run lhci`. Expected: all passed; budget under 90 KB; Lighthouse assertions pass.
- [ ] **Step 5:** Run `CONTENT_SET=real npm run build` (lead re-runs after merge if the worktree lacks real content). Expected: exit 0; `grep -c 'id="work"' dist/index.html` prints `0`.
- [ ] **Step 6:** Commit: `Compose the home page from scene still frames`.

### Task 9: `/agents` page

**Files:**
- Create: `web/src/pages/agents.astro`
- Test: `web/tests/e2e/agents.spec.ts`

**Interfaces:**
- Consumes: `agents` collection (Task 2); `AgentGraph` full (Task 4); `Base`, `Section` (Task 1).
- Produces: `/agents`.

- [ ] **Step 1: Write failing e2e:**

```ts
test("title, intro and the full graph", async ({ page }) => {
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(agents.title);
  await expect(page.getByText(agents.intro)).toBeVisible();
  await expect(page.locator('[data-scene="agents"] figcaption')).toHaveText(agents.guardrail);
});
test("six numbered stages in order with their bodies", async ({ page }) => {
  await page.goto("/agents");
  const items = page.locator('[data-scene="agents"] ol > li');
  await expect(items).toHaveCount(6);
  for (const [i, s] of agents.stages.entries()) { await expect(items.nth(i)).toContainText(s.title); await expect(items.nth(i)).toContainText(s.body); }
});
test("every practice is listed", ...);
test("result shows only when the content has one", ...);  // example has none: no element [data-result]
test("axe finds no violations in light and dark", ...);
test("no horizontal overflow", ...);
```

- [ ] **Step 2:** Run `cd web && npx playwright test tests/e2e/agents.spec.ts`. Expected: FAIL, 404.
- [ ] **Step 3: Implement.** `h1.t-title` title in columns 2 to 9; intro `.t-lead` in `.col-text`; `AgentGraph` full in `.col-wide` with `.bleed-right`; the stage list's numbers render at 33px weight 700 stretch 125% `.tnum` beside each title (the one place numbered markers are allowed). `Section` "How it holds together" with practices as a two-column `<dl>` from 768 (`dt.t-subhead`, `dd`). `result` as `.t-lead` with `data-result` when present. Title tag `{agents.title}, {site.name}`; description is the intro's first sentence.
- [ ] **Step 4:** Run `cd web && npx playwright test tests/e2e/agents.spec.ts && npm run check`. Expected: 18 passed; 0 errors.
- [ ] **Step 5:** Commit: `Add the agents page`.

### Task 10: `/about` page and 404

**Files:**
- Create: `web/src/pages/about.astro`, `web/src/lib/markdown.ts`
- Modify: `web/src/pages/404.astro`, `web/package.json`, `web/package-lock.json` (dependency `marked`)
- Test: `web/tests/unit/markdown.test.ts`, `web/tests/e2e/about.spec.ts`, `web/tests/e2e/notfound.spec.ts`

**Interfaces:**
- Consumes: collections (Task 2); `CareerScene` (Task 4); `signalSamples`, `samplesToPath` (Task 3); `Base`, `Section`, `Prose`, `format.ts` (Task 1).
- Produces: `/about` with `id={slugify(company)}` on each company group (the career scene's link targets); `renderMarkdown(md: string): string`; the 404 still frame `data-scene="off-piste"`.

- [ ] **Step 1: Write failing tests.** `markdown.test.ts`:

```ts
it("renders paragraphs", () => expect(renderMarkdown("a\n\nb")).toBe("<p>a</p>\n<p>b</p>\n"));
it("renders strong and links", () => expect(renderMarkdown("**x** [y](https://example.com)")).toContain('<strong>x</strong> <a href="https://example.com">y</a>'));
```

`about.spec.ts`: `h1` "About"; every paragraph of `about_long` present; `[data-scene="career"]` present; for every company in `experience.yaml`, an element with `id = slugify(company)` (import `slugify` from `src/lib/format.ts`); every archive title, project title, education school, skill group, activity title present; portrait `img` has non-empty `alt`, is served from `/_astro/`, and renders no wider than 480px; axe light and dark; no overflow.

`notfound.spec.ts`: the moved phase 0 test (status 404, `h1` "This page went off-piste.", link "Back to the home page" to `/`), plus `[data-scene="off-piste"] svg path` present.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/markdown.test.ts && npx playwright test tests/e2e/about.spec.ts tests/e2e/notfound.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `markdown.ts`: `marked` at build time only, GFM, no header ids.
  - `about.astro`: `h1.t-title` "About"; `about_short` `.t-lead`; `about_long` through `Prose` in `.col-text`, with the portrait (`bogdan.png` via `astro:assets` `Image`, widths 240 and 480, `sizes="(min-width: 1024px) 240px, 50vw"`, alt "Portrait of {name}") in `.col-visual` from 1024 and above the text below. Then sections: "Experience" (`CareerScene` in `.col-wide`, then every row grouped by company: `h3.t-subhead` company with its `id`, each title with `formatRange` in `.t-small .tnum` and its summary); "Education"; "Projects" (title linked when `url`, description, stack `.t-small`); "Archive" (compact `<ul>`, one item each: bold title, description, award in `.t-small` when present, "Code" and "Demo" links when present); "Skills" (`<dl>`, group then items joined ", "); "Activities"; "Outside work" (interests joined ", " and "I speak {languages joined with commas and 'and'}."). Title tag `About, {site.name}`.
  - `404.astro`: keep the phase 0 heading and link; under them `<figure data-scene="off-piste" data-frame="final" class="bleed-right">` with an `aria-hidden` SVG `viewBox="0 0 1600 240"`: the signal from `signalSamples({ seed: 404, count: 200 })` drawn over the first 60% of the width in the top 120 units, then a straight drop to below the frame's bottom edge at 64%, 2px `currentColor`, non-scaling stroke.
- [ ] **Step 4:** Run the Step 2 command. Expected: unit 2 passed; e2e all passed.
- [ ] **Step 5:** Run `cd web && npm run check && CONTENT_SET=real npm run build`. Expected: 0 errors; exit 0.
- [ ] **Step 6:** Commit: `Add the about page and the off-piste 404 frame`.

### Task 11: Quality gates on every route and both sets

**Files:**
- Create: `web/scripts/budget-lib.mjs`, `web/lighthouserc.cjs`, `web/tests/unit/budget.test.ts`, `web/tests/e2e/static.spec.ts`, `web/tests/e2e/sets.spec.ts`
- Modify: `web/scripts/check-budget.mjs`, `web/playwright.config.ts`, `.github/workflows/ci.yml`, `web/package.json` (only the `lhci` script, if the config path must be passed)
- Delete: `web/lighthouserc.json`

**Interfaces:**
- Consumes: every route (Tasks 6 to 10); `CONTENT_SET`, `CONTENT_DIR`.
- Produces: `npm run budget` checks every HTML file in `dist/`; `npm run lhci` audits every route of the current build; `E2E_PORT` env for Playwright (default 4321); CI checks both sets.

- [ ] **Step 1: Write failing unit tests** in `budget.test.ts` against `budget-lib.mjs`:

```ts
it("finds module scripts and modulepreloads in any attribute order", () =>
  expect(scriptsInHtml('<link href="/_astro/a.js" rel="modulepreload"><script type="module" src="/_astro/b.js"></script>')).toEqual(["/_astro/a.js", "/_astro/b.js"]));
it("follows static and dynamic imports between chunks", () => {
  const files = { "/_astro/b.js": 'import"./c.js";const m=()=>import("./d.js")', "/_astro/c.js": "", "/_astro/d.js": 'import{x}from"./c.js"' };
  expect(reachableChunks(["/_astro/b.js"], p => files[p]).sort()).toEqual(["/_astro/b.js", "/_astro/c.js", "/_astro/d.js"]);
});
it("lists every HTML route in dist", ...);   // temp dir with index.html, about/index.html, 404.html -> ["/", "/about/", "/404.html"]
```

`LAZY_EXCLUDE: RegExp[] = []` is exported for phase 3's egg and ask chunks.

- [ ] **Step 2:** Run `cd web && npm test -- tests/unit/budget.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `budget-lib.mjs` and rewrite `check-budget.mjs` to print one line per route (`/about/  1.2 KB gzip`) and exit 1 naming each route over 90 KB. Run the Step 2 command. Expected: 3 passed.
- [ ] **Step 4: Write `static.spec.ts`.** Routes from content: `/`, `/about`, `/agents`, `/work/<each id>`, `/no-such-page`.

```ts
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  for (const r of routes) test(`${r} shows its still frames and copy`, async ({ page }) => {
    await page.goto(r);
    for (const f of await page.locator("[data-scene]").all()) { await expect(f).toBeVisible(); await expect(f).toHaveAttribute("data-frame", "final"); }
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("footer [data-nameplate]")).toContainText(site.nameplate.model);
    for (const text of copyFor(r)) await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  });
});
test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  for (const r of routes) test(`${r} runs no animation`, async ({ page }) => {
    await page.goto(r);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
for (const r of routes) test(`${r} only loads the status light script`, ...);   // script srcs equal the set found on / (the andon chunk); /print/resume has none
for (const r of routes) test(`${r} has no axe violations in dark mode`, ...);     // runs at every width; the w1440 project is the spec's dark pass
for (const r of routes) test(`${r} does not overflow`, ...);
```

`copyFor`: `/` gets the tagline, every pillar title and body, every featured title, every stage title; `/about` gets every `about_long` paragraph's first 40 characters; `/agents` every stage body; work pages their summary.

`sets.spec.ts`, tagged `@real`, run with `CONTENT_SET=real`: `/` has no `#work` section, no "See my work" link and no "Work" nav link; `/work/factory-briefing-agent` is 404; `/agents`, `/about` and `/resume.pdf` are 200.

- [ ] **Step 5:** `playwright.config.ts`: port from `E2E_PORT` (default 4321); `grepInvert: /@real/` unless `CONTENT_SET=real`, in which case `grep: /@real/`. Run `cd web && npx playwright test tests/e2e/static.spec.ts`. Expected: all pass. A failure here is a page defect: fix only test plumbing in this task and report page defects to the lead with the route and assertion.
- [ ] **Step 6: `lighthouserc.cjs`.** Collect every `index.html` and `404.html` in `dist/` except `print/`, 3 runs each, mobile emulation; assertions: performance, accessibility, best-practices `minScore 0.95` (error); `cumulative-layout-shift` `maxNumericValue 0.02` (error); `largest-contentful-paint` `maxNumericValue 1500` (warn). Check in Context7 that lhci reads a `.cjs` config; if not, generate `lighthouserc.json` from a script instead.
- [ ] **Step 7: CI.** In the `web` job, after `npm run e2e`: `CONTENT_SET=real E2E_PORT=4322 npx playwright test --grep @real`; then for each set in order `example`, `real`: `npm run build`, `npm run budget`, `npm run lhci`, each with `CONTENT_SET` set. Add `timeout-minutes: 30` to the job. Run `actionlint`. Expected: no findings.
- [ ] **Step 8: Verify locally**, from `web/`:
  - `npm test` → all pass.
  - `npm run e2e` → all pass (no `@real` tests run).
  - `CONTENT_SET=real E2E_PORT=4322 npx playwright test --grep @real` → all pass.
  - `CONTENT_SET=example npm run build && npm run budget && npm run lhci` → every route listed under 90 KB; all assertions pass.
  - `CONTENT_SET=real npm run build && npm run budget && npm run lhci` → same.
- [ ] **Step 9:** Commit: `Enforce budgets, Lighthouse and no-JS checks on every route`.

### Task 12: Deploy readiness for the first soap deploy

**Files:**
- Modify: `deploy/smoke.sh` (route checks), `deploy/RUNBOOK.md`

**Interfaces:**
- Consumes: the built images (Tasks 6 to 11), phase 0 runbook and stack variables.
- Produces: a runbook the owner follows end to end; agents never merge, push `develop`, or touch the droplet's nginx.

- [ ] **Step 1: Write the failing smoke checks first.** Add to `smoke.sh`: `/about` and `/agents` are 200 and contain `<h1`; `/print/resume` answers 200 with `noindex`; `/` contains `data-scene="signal"`. Use the published phase 0 images (tag = full SHA from `git rev-parse 48236a4`; CI tags with the full SHA): `IMAGE_TAG=<sha> WEB_PORT=8081 SITE_ENV=local docker compose -f deploy/site.compose.yml up -d --wait && deploy/smoke.sh http://127.0.0.1:8081`. Expected: `FAIL /about is not 200` (or the first new check). Bring it down.
- [ ] **Step 2:** Build both images from the branch head with `CONTENT_SET=example` as `:local`, rerun smoke. Expected: every line `ok`. Bring it down.
- [ ] **Step 3: Runbook.** Rewrite "Before you start" and add a section "Phase 1 deploy" before step 1, owner steps only:
  1. Confirm CI is green on `rewrite` at the commit the lead names.
  2. Take the rewrite tree wholesale into `develop` (the spec's first-deploy rule) without rewriting history: `git fetch && git switch -c deploy-phase-1 origin/rewrite && git merge -s ours origin/develop -m "Take the rewrite tree into develop" && git switch develop && git pull --ff-only && git merge --ff-only deploy-phase-1 && git push origin develop`. Check: `git diff origin/rewrite develop --stat` prints nothing.
  3. Watch CI on `develop` publish `site-web:develop` and `site-api:develop`.
  4. Steps 1 to 6 of the existing runbook (swap, packages, stack, webhook secret, nginx block, smoke).
  5. A review list on `https://soap.pozderca.com`: each page at phone and desktop widths, system dark mode, JavaScript off in the browser, `/resume.pdf` opens as one page, the status light turns green, and the response carries `X-Robots-Tag: noindex`.
  Keep the rollback section; add "Bad content: set `IMAGE_TAG` to the previous SHA" under it. Production cutover stays the phase 4 stub.
- [ ] **Step 4:** Verify: `bash -n deploy/smoke.sh` exits 0; from the repo root `grep -niE -f .handoff/banned-terms.txt deploy/RUNBOOK.md deploy/smoke.sh` prints nothing (lead runs it if the worktree lacks `.handoff/`).
- [ ] **Step 5:** Commit: `Prepare the runbook for the first soap deploy`.

## Exit

CI is green on `rewrite` with every gate: unit, e2e at three widths including the JS-disabled, reduced-motion and dark passes, the real-set e2e, budgets on every route of both sets, Lighthouse on every route of both sets, and the image smoke test including `/resume.pdf`. The owner has a runbook for the first deploy to `soap.pozderca.com` and performs it; agents do not merge or deploy. Phase 2 gets its own plan.
