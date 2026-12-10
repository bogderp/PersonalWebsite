# Particle redesign: design

Date: 2026-12-10. Branch: `rewrite`. Supersedes the **Frontend** and **Resume PDF**
sections of `2026-12-09-site-rewrite-design.md`, and its Intent line about the signal
line. Everything else in that document (content sets, API, containers, deploy, branches,
copy rules, tests) still holds unless this document says otherwise.

## Intent

The owner found the phase 2 site "lame and basic": nothing on it looked complex or
intriguing. The goal now is a site that makes a visitor think "how did he do this?",
in the company of wodniack.dev, animejs.com and logartis.info. The concept, which the
owner approved after a spike he called "epic", is **one set of particles, many
shapes**. A single GPU particle cloud re-forms into a new shape for each part of his
story, as a guided vertical scroll. It still has to position him as a senior engineer
who builds production AI agents, which is why the craft has to be visible.

## Goals

- Home is a guided scroll story. One particle cloud morphs between formations, one per
  beat, with the text for each beat in real HTML beside it.
- A fixed vertical side timeline lists the acts with ticks for beats. Clicking a point
  scrolls there smoothly, so a visitor can jump straight to "now".
- The simulation is frame-rate independent and native at 120 Hz and above, with
  adaptive quality on weaker devices.
- Drag, touch or touchpad rotates and tilts the 3D formations. Hovering makes a soft
  ripple. The cursor never blows the particles apart.
- The palette is modern, colourful and tasteful (not mono). Each act has its own
  colour pair, and the timeline and text accents share it.
- The whole site moves to the new look in one release: home, /about, /work/<slug>,
  /agents and 404 (approach A).
- Every page still works with JS off, with reduced motion and without WebGL.

## Non-goals

- The industrial/manufacturing theme, which is dropped entirely (owner: he is not tied
  to one industry). That covers the andon light, nameplate, line status and signal line.
- Generating the resume from the site.
- A chat-first experience. The visitor is guided, and asking the agent is an optional
  invitation.
- The phase 3 work itself: the /api/ask UI and the easter eggs. This design only
  leaves room for them (see Eggs).

## Anti-goals

- Particle effects that make the text harder to read, or text that only exists inside
  the canvas.
- A scroll that feels heavy or janky. The spike's scroll was not smooth, and v1 has to
  fix that.
- Kitsch. That means flags, stock icons, recognisable game characters or anything
  copied from an existing game. Personal touches stay abstract and quiet.
- Employer-confidential material in any commit (the repo is public). Copy follows the
  existing copy rules.

## Approaches

- **A, evolve `rewrite` (picked; owner: "go with your recommendation").** Keep Astro
  (static output), the API, both containers, CI, the content collections, the e2e and
  perf harness, and the budget and chunk scripts. The home page becomes the particle
  story. Retire the industrial scenes and tokens, and re-skin every other page in the
  same release. Costs a longer v1 than B.
- **B, particle home first.** Ship the story and leave the other pages in the old
  look. Faster to a first deploy, but the site would look like two different websites
  until the second pass. Rejected.
- **C, a fresh three.js/R3F app.** Rejected because it would lose the static,
  no-JS, accessibility and infrastructure work for no visual gain. The spike shows raw
  WebGL2 is enough.

## The story (lead's proposal; owner said to go with the lead's calls)

The structure is data, not code (owner: not limited to seven parts; each part can have as
many sections as it wants). The story has any number of acts, and each act has any
number of beats. Adding either one is a content edit, plus a new formation only when a
beat needs a new shape. Nothing in the engine, timeline, posters or tests assumes a count.
The v1 content below is chronological, as in the spike, ending on "now" and then home:
seven acts of 1 to 3 beats each. Each beat has its own formation, or a camera or state
change within its act's formation, plus a kicker, a heading and a short body.

| # | Act | Beats → formation |
|---|-----|-------------------|
| 0 | Hello | **Name**: stacked "Bogdan / Pozderca." as text particles (HTML h1 is the LCP). **Roots**: owner: moved from Romania to Michigan at age 2. A particle outline of Romania forms in the Romanian flag colours (blue, yellow, red, toned to sit in either theme's palette; the owner had first pictured the flag colours showing up). It streams west across the Atlantic and settles over Michigan, and the colours blend into the act's pair as it lands. This is the dual US/Romanian identity, done tastefully. |
| 1 | Michigan State, 2014–2018 | **Code and the genome**: DNA helix (spike). **Research**: the helix unwinds into sequence columns. |
| 2 | Recruiting software, 2017–2022 | **Connecting people**: network graph (spike). **Scale**: the network zooms out into a dense web. |
| 3 | Creator advertising, 2023–2025 | **A wall of content**: mosaic of tiles (spike). **Campaigns**: tiles flow into campaign streams. |
| 4 | Now | **Production AI agents**: agent graph (spike). **How it's built**: the graph lights its tool-call paths in sequence. **Ask**: an invitation to ask the agent (see Ask). |
| 5 | Off the clock | **Games**: an original pixel-art controller and d-pad that breaks into falling blocks. **Snowboarding**: a mountain ridge with a carved S-trail and a powder spray. **Music**: a ring of equalizer bars animated by a synthetic beat (no audio). |
| 6 | Chicago | **From the lake**: a 3D map of downtown (below), default camera on Lake Michigan looking west. **Buckingham Fountain**: the camera eases to Grant Park and the fountain's tiers, with particles as the water. **Say hello**: the contact form (see Contact), with the skyline behind. |

Act and beat copy lives in content (below), so the owner can reword without touching
code. The number of beats per act is data. Formations are code, registered by id.

### Chicago

The owner wants it "effectively a 3D map", recognisable, with the default view from
the lake. It must include:

- the Chicago River (main stem plus the start of the north and south branches);
- the shoreline from roughly Navy Pier to the Museum Campus, with Navy Pier itself;
- Buckingham Fountain in Grant Park, modelled accurately: the three stacked basins and
  the four sea-horse groups as clusters, with the water as moving particles (owner:
  "you gotta include buckingham fountain");
- the ten tallest downtown buildings, with accurate footprints, heights and silhouettes
  (spires and setbacks included). The builder takes the list and heights from one
  cited public source and records it in a code comment;
- general filler blocks for the rest of the grid, at plausible heights.

The spike's address-grid placement (`skyline.ts`) is the starting point.

## The page

```
┌──┬───────────────────────────────────────────────┐
│● │  01  MICHIGAN STATE · 2014–2018                │
│┊ │  Code and the genome.          [ helix, 3D ]   │
│○ │  body text…                    drag to rotate  │
│┊ │                                                │
│○ │                                                │
│○ │                                                │
└──┴───────────────────────────────────────────────┘
 ↑ fixed timeline: acts (dots) + beat ticks, current lit in the act's colours
```

- **Canvas.** One full-viewport fixed WebGL2 canvas sits behind the content and is
  `aria-hidden`. The text column scrolls over it. Formations sit on the side opposite
  the text on desktop, and below or behind the text (dimmed) under 768px.
- **Timeline.** It is built from the content, so it works for any number of acts and beats.
  When the acts do not fit the viewport height, the list scrolls with the current act kept
  in view. On desktop it is a `<nav>` fixed to the left edge. Acts are links to
  `#act-id`, with beat ticks under the current act, `aria-current` on the active one, and
  hover labels. Under 768px it is a thin progress rail on the edge, and tapping it opens
  a sheet listing the acts. Links work with JS off (plain anchors). With JS, the scroll
  to a point is a smooth eased Lenis scroll, and the formations morph along the way
  instead of jumping.
- **Scroll.** Lenis smooth scroll, kept from the phase 2 stack. Each beat is about one
  viewport of scroll, with no snapping. Morph progress follows scroll progress through
  the beat. The particle simulation runs on its own clock, so it never stalls when
  scrolling stops.
- **Interaction.** With a pointer, dragging rotates (yaw) and tilts (pitch, clamped),
  with inertia that settles back toward the beat's idle motion. On touch, horizontal
  drags on the formation rotate it and vertical drags scroll (axis lock on the first
  movement). Hovering makes a soft ripple that displaces the particles slightly and
  never scatters them.
- **Type.** Archivo variable stays (already self-hosted and subset). The stacked name
  uses its width and weight axes.
- **Themes.** The site follows the system light or dark setting, with no toggle. Dark: a
  near-black ground with bright additive particles, as in the spike. Light: an off-white
  ground with dark, saturated particles (owner: "a dark particle pattern for light
  theme"), drawn with normal alpha blending instead of additive, because additive glow
  vanishes on white. Theme changes apply live without reloading the engine.
- **Palette.** Each act has a colour pair per theme (starting from the spike's pairs for
  dark, with deeper versions for light), exposed as `--c1`/`--c2` for accents. Body text
  stays neutral for AA contrast in both themes. The other pages use the same base and
  neutrals and take one act's pair as their accent.

## Going deeper

The owner: the main reader is a potential employer, and that reader needs a way to go
deeper than the few sentences a beat shows. The owner also liked the work-ethic and
agentic material from the phase 2 build (the pillars in `site.yaml` and the
"How I build with agents" content in `agents.yaml`). The story is the trailer, and the
pages are the full read:

- **Every beat can carry an optional "go deeper" link** (content: `more: { href, label }`).
  It is a quiet text link under the body, pointing to a case study (`/work/<slug>`),
  `/agents`, or an `/about` section. The career acts link to their case studies and
  experience. The Now act links to `/agents`.
- **The Now act tells the agent workflow in beats.** The agent graph lights the stages
  from `agents.yaml` (task, plan, delegate, review, merge) in sequence, one short beat
  each, then "how I build with agents" → `/agents`, then the ask invitation.
- **A "How I work" act** follows Now. It has one beat per pillar in `site.yaml`, and its
  formation morphs between three shapes, one per pillar. This is the work-ethic material
  the owner wants kept, and its copy comes from the pillars.
- **For the employer in a hurry:** the header always shows "Resume" (when the PDF
  exists) and "Contact". The first screen also has a quiet "Skip the story →" link to
  `/about`, which holds the whole profile in plain reading order: summary, pillars,
  experience, selected work and interests.
- `/agents` keeps its full content (intro, guardrail, stages, ask Q&A) in the new
  palette. It is the deepest technical read on the site.

## Contact

The owner: "i dont want my email listed. if they want to reach out then i should get an
email from my backend. never expose my contact info".

- No email address, phone number or `mailto:` appears anywhere the site ships: HTML, JS,
  the content sets, the API image or its responses. `contact.email` leaves the site
  schema and both content sets. A build check scans the built output and fails on any
  email address or `mailto:`.
- **Contact form.** It sits in the Chicago act's "Say hello" beat and on `/about#contact`,
  and the header's "Contact" links to it. Fields: name, the visitor's email, message,
  plus a hidden honeypot field. It works without JS: a plain `POST /api/contact` that
  answers with a 303 redirect to a sent or error state. With JS, it posts in place and
  shows the result inline.
- **`POST /api/contact`** (FastAPI) validates the fields and lengths, drops honeypot
  hits and submissions that came faster than a human could type, and rate-limits per
  IP (lead's call: 3 per hour) with a daily global cap set by an environment variable.
  It sends one plain-text email to the owner over SMTP with the visitor's address as
  Reply-To. The recipient and the SMTP credentials come only from environment
  variables, never from the repo or an image. Tests use a fake mailer.
- **API down or SMTP failing:** the form says it cannot send right now and points to
  LinkedIn. It never falls back to showing an address.
- GitHub and LinkedIn stay as public profile links (lead's call: they are profiles, not
  contact details; the owner can drop them).
- His own resume PDF is his to edit. If it shows an email or phone number, that is
  served as he supplies it.

## Other pages (re-skin)

- **/about:** bio, the experience list, skills, the interests (owner: a mix: videogames, snowboarding, music (piano), hockey; this replaces
  the current list in `site.yaml`) and the
  Romanian/US line in prose. A small static particle-style emblem is allowed; no
  WebGL is required.
- **/work/<slug>:** the case studies keep their content and structure. The industrial
  case-study visuals are replaced with palette-styled static SVG versions.
- **/agents:** content kept. The agent-graph GSAP scene is retired and replaced with a
  static SVG graph in the new palette, with motion allowed but optional.
- **404:** in the new palette, with a link home. It may reuse a small particle
  formation if that stays within its budget.
- Cross-document view transitions (CSS) stay for page-to-page navigation. The home canvas
  simply fades out with the page.
- A shared header (name and nav) and footer (the contact form link, GitHub and LinkedIn) in the new palette. The
  andon light and nameplate are removed.

## Resume

The resume is the owner's own designed PDF, a static file he supplies and updates by
hand. It is not generated. It lives at `content/<set>/resume.pdf`, so `real` holds
his file and `example` holds a one-page placeholder, and it is copied into the build
output as `/resume.pdf`. His file has not arrived yet. Until it does, a `real` build with no PDF
prints a warning, leaves out `/resume.pdf`, hides the resume links and points the old
resume URLs at `/about` (lead's call: a missing file must not block a staging deploy). The old URLs `/resume`, `/resume.html`,
`/Bogdan-Pozderca-Resume.pdf` and `/index.php` keep their 301 redirects, now pointing
at `/resume.pdf` (and `/` for `/index.php`). The resume pipeline is removed: the
`/print/resume` route, the Print layout, `scripts/render-resume.mjs`, `pdf-lib`,
`lib/resume.ts` and the Playwright step in the image build.

## Mobile

The owner: "mobile compatibility is very important". Phones are a first-class target, not
a scaled-down desktop:

- **Every formation has a portrait framing.** Its camera and scale are set for a tall,
  narrow screen, and are tested at 375×812 as well as on desktop. Text sits above the
  formation rather than beside it. The formation stays legible, not shrunk into a
  corner.
- **Scrolling stays native.** Lenis never hijacks touch scrolling on phones (native touch
  scroll, with Lenis driving progress and timeline jumps only). A vertical swipe always
  scrolls. Rotating a formation needs a horizontal drag (axis lock).
- **The browser chrome is stable.** When the mobile address bar shows or hides, only the
  height changes. That must not rebuild the engine, re-layout the story or jump the
  scroll position. Layout uses `svh`/`lvh` units, and the canvas ignores height-only
  resizes below a threshold.
- **Battery and heat.** A phone starts at the phone tier (about 37k particles, dpr capped
  at 2) and steps down on slow frames. The simulation pauses when the tab is hidden or
  the canvas is off screen. Low-power mode or a sustained slowdown drops to the next
  tier and stays there.
- **Browsers:** current iOS Safari and Android Chrome are the release targets. A phone
  without WebGL2, or whose context is lost, gets the posters with no broken state, and
  a lost context is restored on return when possible.
- **Touch targets** are at least 44×44 px: the timeline rail, its sheet, the "go deeper"
  links and the form controls. The timeline rail sits where a thumb can reach it.
- **Contact form on phones:** correct input types and `autocomplete` values, no zoom on
  focus (16 px inputs), and the result stays visible above the keyboard.
- **Verification:** e2e at 375 for every story feature. Lighthouse mobile gates as in
  Performance. Before release, the lead checks iOS Safari and Android Chrome on real
  devices or a device lab (owner-assisted if needed).

## Fallbacks

- **JS off:** every beat's text is in the HTML, the timeline anchors work, and every
  beat shows its poster.
- **No WebGL2, or the engine fails:** the same posters are shown and the story still
  reads. One failure on the page never blanks it.
- **`prefers-reduced-motion`:** no simulation, morphing, smooth scroll or ripple. Each
  beat shows its formation as a still frame (the poster), and timeline jumps are
  instant.
- **Posters** are one per beat (a beat that is a camera or state change gets its own
  still), lazy-loaded below the first screen. They are captured from the real engine by a dev script (a Playwright page
  that renders each formation still), committed as AVIF with a WebP fallback, in a dark and a light version (`<picture>` with
  `prefers-color-scheme`), and
  regenerated by hand whenever a formation changes. This keeps headless Chromium out
  of the image build. A test fails if a beat has no poster in either theme.

## The particle engine as a library

The owner: "architect it like a library in a way so that we can easily create new
visualizations as my career progresses". `web/src/particles/` is an internal library
with a public API, kept separate from the site that uses it:

- **One entry point.** `particles/index.ts` exports the engine, the `FormationDef` type,
  the formation registry, the dispersion and palette APIs, and the test helper. The
  site imports only from there.
- **One-way dependency.** Nothing under `particles/` imports site code (`lib/`,
  `content/`, `pages/`, `astro:content`). A unit test enforces it. Story content refers
  to formations only by id.
- **A new visualization is one file plus one registry line.** The file is a
  `FormationDef`: seeded point generation, view and cameras, an optional portrait
  framing, optional modes. The registry line is in `ids.ts`. Then it is a content edit
  to use it in a beat, and `npm run posters` to capture its stills. No engine, director,
  timeline or test-harness change is needed.
- **Shared tools for authors:** the dev playground (`/dev/particles?f=<id>…`, dev builds
  only) to preview any formation in both themes and portrait, and `expectWellFormed` for
  its unit test.
- **A short guide**, `web/src/particles/README.md`, covers adding a formation in those
  steps with one worked example. It is written once the formations exist, so it shows
  the real pattern.

## Performance

- **Rendering:** raw WebGL2 GPGPU as in the spike (position/velocity textures and
  ping-pong passes), with no three.js. Particle tiers start from the spike's numbers
  (about 102k on desktop, about 37k on phones), with dpr and count stepped down by
  the existing tier logic (`tier.ts`: last 60 frames or last 1 s) and never stepped
  back up. Frame-rate independent integration, targeting about 8 ms per frame on 120
  Hz displays.
- **Boot:** HTML and CSS first. The h1 name is the LCP, and the particles form the name
  over it and then take over. The engine is a dynamic import started after first
  paint. The existing GPU warm-up in a worker (with a 1 s cut-off) is kept.
- **Budgets:** `/` gets its own route budget: total JS ≤ 90 KB gzip before eggs or
  the ask UI, initial JS ≤ 5 KB, LCP ≤ 1.5 s, CLS ≤ 0.02, and Lighthouse mobile
  performance ≥ 90 (relaxed from 95 for the showpiece, as the owner allowed). Other
  routes keep 95+ and budgets of their current size or smaller. Accessibility and
  best-practices stay at 95+ with axe blocking. All gates stay at `error` (phase 2b
  default).
- **Formation data** (Chicago footprints, outlines, point sets) may ship as lazy binary or
  JSON assets and is not counted as JS. Formations load per act, ahead of the reader.
  Formation data for `/` stays at or under 150 KB gzip in total, tracked by the budget
  script (lead's call).
- **Software GL** (SwiftShader or llvmpipe, as on CI runners and some real machines) is
  detected from the renderer string and starts at the lowest tier. The gates stay
  blocking. They are not loosened to warnings to get CI green.
- GSAP is not used on `/`. The builder removes it from the dependencies if no
  remaining page needs it.
- The spike's scroll was not smooth. The builder profiles it before building
  formations on top (CPU per frame, uploads per frame, layout reads during scroll) and
  fixes the cause.

## Content

There is a new `story.yaml` per content set, validated by a Zod schema: acts (id,
title, years, colour pair) → beats (id, kicker, heading, body markdown, formation id,
optional camera preset). `real` copy is drafted by the lead from the existing
`site.yaml`/`experience.yaml`, follows the copy rules, and is flagged for the owner to
read, the same way `ask.yaml` was. `example` gets placeholder copy for every beat.
Employer names appear only where the existing real content already uses them.

## Ask

The "Now" act's last beat is an invitation, not a chat box: one line and a button. In
v1, before phase 3, the button links to `/agents`. In phase 3 it opens the lazy ask
island in place. The API's status (formerly the andon light) shows only there, as a
quiet "available" or "offline" note next to the button.

## Eggs (phase 3, room left in v1)

The owner's idea: keys **1–4** switch particle modes, as a design swap and/or a
dispersion pattern. v1 exposes an engine API that phase 3 will use: `setPalette(id)` and
`setDispersion(id)`, where dispersion covers the current flow, ripple, random scatter
and one more. The lead proposes: 1 = current, 2 = ripple field, 3 = random drift,
4 = palette swap to a "night mode" pair. The egg itself (a key listener in the eggs
registry, ignored while typing in inputs) ships in phase 3. Other eggs may be
games-themed. Eggs never block the story or change the copy.

**Winter egg (owner idea, phase 3):** a festive winter mode with festive lights, snow,
reindeer and Santa. Snow falls through every formation, the palette swaps to warm
string-light colours, and a reindeer-drawn sleigh formation crosses the Chicago skyline.
It has a hidden trigger, and from December 1 to January 6 there is also a quiet
seasonal hint (a few drifting flakes). It is built only from the library: new
formations and a palette, with no engine change. Characters are generic folklore
figures, never a specific film's or brand's designs. It respects reduced motion (a still
snowy poster frame).

## Retired from phase 2

Retired: the scenes and their components (signal, signal-gl, state, career, thread,
title, agents, work scenes), `AndonLight`, `Nameplate`, `lib/andon.ts`, `lib/signal.ts`,
`lib/thread.ts`, `lib/path-point.ts`, the industrial tokens, and the e2e specs that
cover them. Kept and reused: `boot.ts` (idle import), `tier.ts`, the GPU warm-up, the
harness patterns that still apply (reduced-motion and no-JS passes, failure isolation),
the budget and chunk-report scripts, the Lighthouse CI config, the content collections,
and everything in `api/`, the containers and CI.

The spike branch `spike-particles` is reference only and is never merged. Its code is
ported into `web/src/` under test.

## Review of phase 2b

There is no separate Opus final review of phase 2b. Most of what it covered is being
retired. The kept infrastructure (boot, tier, warm-up, budget scripts) is reviewed when
the plan's tasks touch it, and the redesign's final review covers it explicitly.

## Calls made by the lead (owner can override)

- The v1 acts and beats above (the structure itself is open-ended, per the owner), including where Romania, games,
  snowboarding, music and Buckingham Fountain sit.
- The resume PDF lives in the content set, and the example set gets a placeholder.
- Posters are one per beat, committed assets made by a dev script, not built in CI.
- Formation data ships as lazy assets with its own budget of 150 KB gzip.
- Software-GL clients start at the lowest tier.
- Until the owner's PDF arrives, `real` builds leave out `/resume.pdf` and the old resume URLs go to `/about`.
- The proposed 1–4 egg mapping.
- Lighthouse perf ≥ 90 on `/` only.
- Contact rate limit of 3 per IP per hour; GitHub and LinkedIn links kept.

## Left to the builder

- Module layout in `web/src/`, shader structure, and how formations are registered.
- Exact particle counts per tier, dpr steps and the morph easing curves.
- The geometry of each new formation, within the descriptions above.
- The source for Chicago building data (cited in a comment) and the filler block
  generation.
- Test structure, provided it covers: the no-JS and reduced-motion passes, a poster
  for every formation, timeline navigation and `aria-current`, an act/beat count
  unlike v1's (for example, a fixture with 12 acts and one act with 6 beats), both themes, budgets, failure
  isolation, deterministic formation generation (seeded), and the resume redirects.

## About this site (the build showcase)

The owner wants the way this site was designed and built documented and shown. The
build was itself a piece of agent engineering: a lead agent planning, dispatching
parallel workers, reviewing and merging, with the owner steering. He said to go with
the lead's recommendation. For an employer this is the most direct evidence of how he
builds with agents, so the page is candid. It shows the pivots and the bugs that review
caught, not only the finished result, because judgment and a process that corrects
itself are the point.

### Route and navigation (lead's call)

- **Route `/making-of`**, page title "How this site was built". The path is short and
  literal and reads well in a link preview. "Colophon" was rejected because most
  readers do not know the word.
- **Footer link "About this site"** on every page, after Contact, GitHub and LinkedIn.
  It is shown only when the content set has a build log (below), the same rule as the
  resume link.
- **Cross-link from `/agents`**: one quiet line at the end of the page, "See how this
  site was built", because `/agents` describes the workflow in general and
  `/making-of` is the worked example. The story is not changed: its `built` beat keeps
  its more-link to `/agents`, and the real story copy is still under owner review.
- It is not in the header nav, which stays Work, Agents, About, Resume and Contact.

### Narrative arc

The page reads top to bottom in plain HTML, in this order:

1. **Intro.** One paragraph: the site was built by AI agents he directed, over a set
   number of days, and this page shows the process with the numbers and the mistakes
   left in.
2. **Figures.** A row of stat tiles (below).
3. **The pipeline**, one short step each: brainstorm (a design conversation with the
   owner, ending in options and a recommendation) → spec (a written design the owner
   approves) → plan (tasks with files, interfaces, failing tests and gates) →
   pre-flight (a scan of the plan for conflicts between tasks, ruled on before any
   code) → waves of parallel workers (each in its own git worktree, on disjoint files)
   → per-task review (a fresh reviewer per task, against the spec) → fix loops (back
   to the same worker, at most five rounds) → cherry-pick merges (the lead merges one
   task at a time and re-runs the gates) → final whole-branch review.
4. **Pivots and caught bugs.** Six to ten short stories. Each says what was built or
   assumed, what changed it (owner feedback, review or CI) and what was done. The
   headline pivot is the phase 2 motion system: an industrial-themed site with a GSAP
   scene system was built, reviewed and performance-tuned, the owner found it too
   plain, and it was retired for the particle engine after a one-agent spike.
5. **What the human did.** The owner set the direction and the taste, approved each
   spec, and did the owner-only steps (credentials, deploy, real-device checks).
   Paraphrased, never quoted.
6. **Links out:** the specs and plans in the public repository, `/agents`, and home.

### Figures and how each is counted

The figures live in the build log file (below) and are never computed at build time,
because the records they come from are private and not in the repository. Each tile
shows a number and a label, and a "How these are counted" block under the tiles gives
each figure's one-line recipe. The lead refreshes every value just before the final
review (Task 21), using these recipes:

| Figure | Counted as |
| --- | --- |
| Days | Calendar days from the first commit on the rewrite branch to the commit that closes the final review, inclusive. |
| Commits | `git rev-list --count --no-merges master..rewrite` at the refresh. |
| Plans and tasks | Plan files in `docs/superpowers/plans/` and the `### Task` headings in them. |
| Agent runs | Subagent transcripts in the lead's private session folder (`subagents/*.jsonl`); lead sessions (top-level `*.jsonl`) shown separately. A file count; nothing is read. |
| Reviews | Review and re-review reports in the private ledgers (`*review*.md`), final reviews included. |
| Sent back by review | Ledger review lines whose verdict is Needs fixes, ❌, NOT READY or With fixes. |
| Fix rounds | Ledger lines that record a finished fix round ("fix round N/5"). |
| Pre-flight findings | The findings in each phase's pre-flight scan, summed. |
| Lead rulings | Ledger lines that start with "Ruling". |
| Tests | Unit plus e2e tests passing at the final gate run (Task 21 Step 1). |

The page shows six to ten of these. A figure whose recipe cannot be run is dropped,
not estimated.

### Visual treatment

- **Static and zero-JS.** The page is HTML and CSS with one inline SVG, like `/agents`.
  No WebGL, no engine import, no script. It falls under the other-routes budgets
  (initial JS ≤ 5 KB, total ≤ 90 KB, Lighthouse performance ≥ 0.95).
- **Palette.** The base and neutrals shared by every other page, with the story's
  `accent` act pair. Stat numbers are large Archivo at a wide `wdth` with tabular
  figures in `--c1`; labels and recipes are in `--muted`.
- **The pipeline diagram** is an inline SVG drawn from the build log's stages: a line
  of nodes, one per stage, with the fix loop as a curve from review back to the
  workers. Each pivot is a short side branch ending in a hollow node labelled
  "retired". The SVG is `aria-hidden`, and the ordered list next to it carries the same
  content. Optional CSS-only motion (a dash travelling along the line) runs only under
  `prefers-reduced-motion: no-preference`.
- **No particle formation in v1.** If one is added later (a `build-log` formation is a
  natural phase 3 candidate), it follows "The particle engine as a library": one
  `FormationDef` file plus a registry line, imported only through
  `particles/index.ts`. The static SVG stays as its fallback for JS off, reduced motion
  and no WebGL2.
- **Mobile is first class** (see Mobile). At 375×812 the tiles form a two-column grid,
  the diagram turns vertical (a top-to-bottom line with branches to the right) and stays
  legible without horizontal scrolling, the stories are one column, and every link is
  at least 44×44 px. Nothing overflows at 320.

### Content model

- `content/<set>/build-log.yaml`, validated by `buildLogSchema` in
  `web/src/content/schemas.ts` and loaded as the `buildLog` collection with
  `glob({ pattern: "build-log.yaml" })`. A set without the file builds without the page
  and without the footer link.
- Shape: `asOf` (`YYYY-MM-DD` string), `intro` (markdown), `figures` (4 to 10 of
  `{ id, label, value: non-negative integer, unit?, how }`), `stages` (5 to 12 of
  `{ id, title, body }`, in pipeline order), `stories` (1 to 12 of
  `{ id, kind: "pivot" | "caught", title, before, after, outcome }`), `human` (markdown:
  what the owner did), `links` (`{ label, href }`, `/…` or `https://…`). Ids are
  kebab-case and unique within their list.
- `content/real/build-log.yaml` is curated by the lead from the private records and read
  by the owner before it ships. `content/example/build-log.yaml` and the test fixture
  sets get placeholder copy and round numbers, so CI and soap build the page.

### Sanitization rules

The records behind the page are private and full of detail that must not ship. The
committed build log, and anything rendered from it, never contains:

- the owner's email address, a phone number or a `mailto:` (the existing output scan
  already fails the build on these);
- employer-internal names (systems, teams, codenames) or customer names; employer names
  appear only where `content/real/` already uses them;
- ticket, issue or PR numbers, CI run ids or commit shas;
- raw transcript text, agent ids, worktree paths or private file paths;
- the owner's words in quotation marks. His feedback is paraphrased (for example, the
  owner found the phase 2 site too plain), never quoted.

A unit test (`lintBuildLog`) fails on email addresses, `mailto:`, `#123`-style and
`ABC-123`-style references, "PR" or "ticket" followed by a number, hex runs of 7 or more
characters that include a digit, `.jsonl` or `.superpowers` paths, and any straight or curly double-quoted
span in the copy. The lead runs the banned-terms grep on the diff. The owner reads the
real build log before the branch is merged to `develop`; until then the ledger lists it
as awaiting his review, like the real story copy.
