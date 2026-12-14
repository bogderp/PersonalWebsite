// Two-up layout: regroups story beats into one screen each, wide screens only; phones keep one column.
// ?layout=one shows the one-beat-per-screen page for comparison.
import { setTrioFocus, setTrioVariant } from "./formations/trio-layout";
const CSS = `
article.beat[data-group]{position:relative;display:grid;place-items:center;min-height:100svh;padding-block:64px}
.two-grid{display:grid;grid-template-rows:1fr 1fr;width:min(100%,calc((100svh - 128px) * 16 / 9));aspect-ratio:16/9}
.two-grid.duo{grid-template-columns:1fr 1fr}
.two-grid.trio{grid-template-columns:repeat(3,1fr)}
.two-cell{display:flex;align-items:center;min-height:0;padding:12px 28px}
.two-grid.trio .two-cell{align-items:start;padding-top:20px}
.two-cell .beat-copy{width:100%;font-size:.94em}
.two-grid.trio .two-cell .t-heading{font-size:clamp(22px,2.2vw,32px)}
`;

// ?trio= spike: on a 16 x 9 unit lattice, a cell spans column lines a/b and row lines c/d (line = x + 9, 5.5 - y).
const TRIO_CSS = `
.two-grid.trio.alt{grid-template-columns:repeat(16,1fr);grid-template-rows:repeat(9,1fr)}
.two-grid.trio.alt .two-model{display:none}
.two-grid.trio.alt .two-cell{padding:0 12px;align-items:center}
.two-grid.trio.alt .two-cell .beat-copy{font-size:1em}
.two-grid.trio.alt .t-body,.two-grid.trio.alt .t-lead,.two-grid.trio.alt p{font-size:clamp(15px,1.25vw,22px);line-height:1.4}
.trio-stage .two-cell:nth-child(4){grid-area:7/1/10/6}
.trio-stage .two-cell:nth-child(5){grid-area:7/6/10/12}
.trio-stage .two-cell:nth-child(6){grid-area:7/12/10/17}
.trio-stage .two-cell{align-items:start}
.trio-stage .t-heading{font-size:clamp(28px,3vw,52px)}
.two-grid.trio-stairs{grid-template-rows:repeat(18,1fr)}
.two-grid.trio-stairs .two-cell:nth-child(4){grid-area:1/9/7/17;padding-left:44px}
.two-grid.trio-stairs .two-cell:nth-child(5){grid-area:6/1/13/9;align-items:start;text-align:right;padding-right:44px}
.two-grid.trio-stairs .two-cell:nth-child(6){grid-area:13/9/19/17;align-items:end;padding-left:44px}
.trio-stairs .t-heading{font-size:clamp(30px,3.2vw,56px)}
.trio-stairs .t-body,.trio-stairs p{font-size:clamp(14px,1.1vw,20px)!important}
.trio-spot .two-cell:nth-child(4){grid-area:7/1/10/6}
.trio-spot .two-cell:nth-child(5){grid-area:7/6/10/12;text-align:center}
.trio-spot .two-cell:nth-child(6){grid-area:7/12/10/17}
.trio-spot .two-cell{align-items:start}
.trio-spot .two-cell:nth-child(5) .t-heading{font-size:clamp(30px,3vw,52px)}
.trio-spot .t-heading{font-size:clamp(22px,2.2vw,36px)}
`;

interface Group {
  kind: "duo" | "trio";
  match: (el: HTMLElement) => boolean;
  /** Grid order: a beat index into the matched beats, or -1 for a model cell. */
  cells: number[];
}

const GROUPS: Group[] = [
  { kind: "duo", match: (el) => el.dataset.formation === "agent-paths" && ["3", "6"].includes(el.dataset.focus ?? ""), cells: [0, -1, -1, 1] },
  { kind: "trio", match: (el) => el.dataset.formation === "pillars", cells: [-1, -1, -1, 0, 1, 2] },
  { kind: "trio", match: (el) => el.dataset.formation === "projects" && Number(el.dataset.focus) <= 3, cells: [-1, -1, -1, 0, 1, 2] },
  { kind: "duo", match: (el) => el.dataset.formation === "projects" && Number(el.dataset.focus) >= 4, cells: [0, -1, -1, 1] },
  { kind: "duo", match: (el) => el.dataset.formation === "factory", cells: [0, -1, -1, 1] },
  { kind: "duo", match: (el) => el.dataset.formation === "career-pair", cells: [0, -1, -1, 1] },
];

// Regrouping moves beats after the browser's anchor scroll, leaving it stale; redo it instantly.
// Scroll anchoring can't be trusted to: it keeps a beat peeking in by a subpixel, and Safari has none.
export function rescrollToHash() {
  const id = location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : "";
  const target = id ? document.getElementById(id) : null;
  (target?.closest<HTMLElement>("article[data-group], section.deck") ?? target)?.scrollIntoView({ behavior: "instant" });
}

const trioAlt = (tv: string | null) => (tv === "stage" || tv === "spot" ? tv : tv === "row" ? "" : "stairs");

/** Re-arranges every trio grid in place (the Studio's trio control); returns the wraps whose build focus changed. */
export function setTrio(tv: string | null): HTMLElement[] {
  setTrioVariant(tv);
  const alt = trioAlt(tv);
  const out: HTMLElement[] = [];
  for (const grid of document.querySelectorAll<HTMLElement>(".two-grid.trio")) {
    grid.className = `two-grid trio${alt ? ` alt trio-${alt}` : ""}`;
    const wrap = grid.parentElement!;
    // Variant rides on focus (build ctx and key); 2..4 pick the layout, row keeps the beat's own.
    const focus = alt ? String(2 + ["stage", "stairs", "spot"].indexOf(alt)) : wrap.dataset.rowFocus;
    if (wrap.dataset.focus === focus) continue;
    if (focus === undefined) delete wrap.dataset.focus;
    else wrap.dataset.focus = focus;
    out.push(wrap);
  }
  return out;
}

export function applyTwoUp() {
  if (new URLSearchParams(location.search).get("layout") === "one" || innerWidth < 1024) return;
  const style = document.createElement("style");
  // Scoped to .alt grids, so it is harmless for row and ready for a live switch.
  style.textContent = CSS + TRIO_CSS;
  document.head.append(style);
  const alt = trioAlt(new URLSearchParams(location.search).get("trio"));
  const all = [...document.querySelectorAll<HTMLElement>("article.beat")];
  for (const g of GROUPS) {
    const els = all.filter(g.match);
    const n = Math.max(...g.cells) + 1;
    if (els.length !== n) continue;
    const first = els[0]!;
    const wrap = document.createElement("article");
    wrap.className = "beat";
    Object.assign(wrap.dataset, { beat: first.dataset.beat, formation: first.dataset.formation, focus: first.dataset.focus, art: "full", group: g.kind });
    const grid = document.createElement("div");
    grid.className = `two-grid ${g.kind}${g.kind === "trio" && alt ? ` alt trio-${alt}` : ""}`;
    if (g.kind === "trio" && first.dataset.focus !== undefined) wrap.dataset.rowFocus = first.dataset.focus;
    // Variant rides on focus (build ctx and key); 2..4 pick the layout.
    if (g.kind === "trio" && alt) wrap.dataset.focus = String(2 + ["stage", "stairs", "spot"].indexOf(alt));
    wrap.append(grid);
    first.before(wrap);
    for (const c of g.cells) {
      if (c < 0) {
        grid.append(Object.assign(document.createElement("div"), { className: "two-model" }));
        continue;
      }
      const el = els[c]!;
      el.querySelector(".poster")?.remove();
      el.className = "two-cell";
      if (g.kind === "trio") {
        const i = c;
        const on = () => setTrioFocus(i), off = () => setTrioFocus(-1);
        el.addEventListener("pointerenter", on); el.addEventListener("pointerleave", off);
        el.addEventListener("focusin", on); el.addEventListener("focusout", off);
      }
      grid.append(el);
    }
  }
  rescrollToHash();
}
