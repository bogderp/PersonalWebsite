// Swipe deck: on narrow screens each two-up group (see two-up.ts) becomes one screen, the model on
// top and the beats below as a native scroll-snap row. Swiping a card morphs to that card's own beat.
import { beatProgress } from "./scroll";
import { rescrollToHash } from "./two-up";

const CSS = `
section.deck{position:relative;display:grid;grid-template-rows:minmax(34svh,1fr) auto auto;min-height:100svh;padding-block:calc(var(--header-h) + 4px) 20px}
.deck-stage{touch-action:pan-y pinch-zoom}
.deck-row{display:flex;gap:var(--gutter);overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scrollbar-width:none;margin-inline:calc(-1 * var(--gutter));padding-inline:var(--gutter);scroll-padding-inline:var(--gutter)}
.deck-row::-webkit-scrollbar{display:none}
.deck-row:focus-visible{outline:2px solid var(--c1);outline-offset:-2px}
.deck-row > .beat.deck-card{display:block;flex:0 0 100%;min-height:0;padding:0;scroll-snap-align:center;scroll-snap-stop:always}
.deck-card .beat-copy{font-size:.94em}
.deck-card .beat-copy h2{margin-bottom:10px}
.deck-card .poster{display:none}
html[data-gl="off"] .deck-card .poster,html:not([data-gl]) .deck-card .poster{display:block;margin-top:16px}
html[data-gl="off"] .deck-stage,html:not([data-gl]) .deck-stage{display:none}
.deck-dots{display:flex;justify-content:center;gap:4px;padding-top:10px}
.deck-dots button{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;background:none;cursor:pointer}
.deck-dots button::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--muted);opacity:.45;transition:opacity .2s,background .2s}
.deck-dots button[aria-current="true"]::after{background:var(--c1);opacity:1}
`;

type Kind = "duo" | "trio";

// Same beats as two-up.ts GROUPS; duplicated so the two layouts can evolve apart.
const GROUPS: { kind: Kind; n: number; match: (el: HTMLElement) => boolean }[] = [
  { kind: "duo", n: 2, match: (el) => el.dataset.formation === "agent-paths" && ["3", "6"].includes(el.dataset.focus ?? "") },
  { kind: "trio", n: 3, match: (el) => el.dataset.formation === "pillars" },
  { kind: "trio", n: 3, match: (el) => el.dataset.formation === "projects" && Number(el.dataset.focus) <= 3 },
  { kind: "duo", n: 2, match: (el) => el.dataset.formation === "projects" && Number(el.dataset.focus) >= 4 },
  { kind: "duo", n: 2, match: (el) => el.dataset.formation === "factory" },
  { kind: "duo", n: 2, match: (el) => el.dataset.formation === "career-pair" },
  { kind: "trio", n: 3, match: (el) => el.dataset.formation === "factory" },
];

export interface Deck {
  el: HTMLElement;
  stage: HTMLElement;
  cards: HTMLElement[];
  /** Card position, 0..n-1, fractional mid-swipe. */
  pos: number;
  /** `now` lands at once, for a jump that cuts under a fade. */
  show(card: number, now?: boolean): void;
}

/** Regroups the matched beats into swipe decks; none on wide screens or with `?layout=one`. */
export function applyDeck(): Deck[] {
  if (new URLSearchParams(location.search).get("layout") === "one" || innerWidth >= 1024) return [];
  const all = [...document.querySelectorAll<HTMLElement>("article.beat")];
  const out: Deck[] = [];
  for (const g of GROUPS) {
    const cards = all.filter(g.match);
    if (cards.length !== g.n) continue;
    if (!out.length) document.head.append(Object.assign(document.createElement("style"), { textContent: CSS }));
    out.push(build(g.kind, cards));
  }
  if (out.length) rescrollToHash();
  return out;
}

// No abort: the deck outlives a stopped story, which then shows each card's poster.
function build(kind: Kind, cards: HTMLElement[]): Deck {
  const el = Object.assign(document.createElement("section"), { className: "deck" });
  el.dataset.deck = kind;
  const stage = Object.assign(document.createElement("div"), { className: "deck-stage" });
  stage.setAttribute("aria-hidden", "true");
  const row = Object.assign(document.createElement("div"), { className: "deck-row", tabIndex: 0 });
  row.setAttribute("role", "region");
  // Titles keep two decks on one page from sharing a landmark name (axe landmark-unique).
  const titles = cards.map((c) => c.querySelector("h2")?.textContent ?? "").filter(Boolean).join(", ");
  row.setAttribute("aria-label", `${titles ? `${titles}: ` : ""}${cards.length} cards, swipe or use the arrow keys`);
  // Lenis would cancel a sideways trackpad wheel otherwise.
  row.dataset.lenisPreventHorizontal = "";
  const dots = Object.assign(document.createElement("div"), { className: "deck-dots" });
  cards[0]!.before(el);
  el.append(stage, row, dots);
  const buttons = cards.map((c, i) => {
    c.classList.add("deck-card");
    c.dataset.deck = kind;
    row.append(c);
    const b = Object.assign(document.createElement("button"), { type: "button" });
    b.setAttribute("aria-label", `Card ${i + 1} of ${cards.length}: ${c.querySelector("h2")?.textContent ?? ""}`);
    b.addEventListener("click", () => deck.show(i));
    dots.append(b);
    return b;
  });
  let stride = 1;
  let lit = -1;
  const read = () => {
    deck.pos = Math.min(cards.length - 1, Math.max(0, row.scrollLeft / stride));
    const at = Math.round(deck.pos);
    if (at === lit) return;
    lit = at;
    buttons.forEach((b, i) => b.setAttribute("aria-current", String(i === at)));
  };
  const measure = () => {
    stride = Math.max(1, (row.scrollWidth - row.clientWidth) / (cards.length - 1));
    read();
  };
  const deck: Deck = {
    el,
    stage,
    cards,
    pos: 0,
    show(card, now = false) {
      const still = now || matchMedia("(prefers-reduced-motion: reduce)").matches;
      row.scrollTo({ left: card * stride, behavior: still ? "instant" : "smooth" });
      if (now) read();
    },
  };
  row.addEventListener("scroll", read, { passive: true });
  new ResizeObserver(measure).observe(row);
  // A sideways swipe that drifts vertically must not also page the story (the pager listens on window).
  let x0 = 0, y0 = 0;
  row.addEventListener("touchstart", (e) => ([x0, y0] = [e.touches[0]!.clientX, e.touches[0]!.clientY]), { passive: true });
  row.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0]!;
    if (Math.abs(t.clientX - x0) > Math.abs(t.clientY - y0)) e.stopPropagation();
  }, { passive: true });
  measure();
  return deck;
}

export interface Screen {
  first: number;
  /** Cards on this screen; 1 for a plain beat. */
  n: number;
  deck: number;
}

/** Screens in page order: each deck's cards share one, every other beat gets its own. */
export function screensOf(count: number, decks: { first: number; n: number }[]): Screen[] {
  const out: Screen[] = [];
  for (let i = 0; i < count; ) {
    const d = decks.findIndex((x) => x.first === i);
    const n = d >= 0 ? decks[d]!.n : 1;
    out.push({ first: i, n, deck: d });
    i += n;
  }
  return out;
}

export interface PairAt {
  a: number;
  b: number;
  t: number;
}

const EDGE = 0.005;

/**
 * Beats on screen and the morph between them. Vertical scroll pairs screens, each deck showing
 * its current card; a deck at rest vertically pairs the two cards a swipe sits between.
 */
export function pairAt(y: number, screens: Screen[], screenTops: number[], vh: number, pos: (deck: number) => number): PairAt {
  const raw = beatProgress(y, screenTops, vh);
  // Screen tops can be fractional while the pager stops on whole pixels.
  const p = raw.t > 1 - EDGE && raw.index + 1 < screens.length ? { index: raw.index + 1, t: 0 } : raw.t < EDGE ? { ...raw, t: 0 } : raw;
  const s = screens[p.index]!;
  const rep = (sc: Screen) => (sc.n > 1 ? sc.first + Math.min(sc.n - 1, Math.max(0, Math.round(pos(sc.deck)))) : sc.first);
  if (s.n > 1 && p.t === 0) {
    const h = Math.min(s.n - 1, Math.max(0, pos(s.deck)));
    const f = Math.floor(h);
    if (h - f > EDGE && h - f < 1 - EDGE) return { a: s.first + f, b: s.first + f + 1, t: h - f };
  }
  return { a: rep(s), b: rep(screens[Math.min(p.index + 1, screens.length - 1)]!), t: p.t };
}
