// Two-up layout: regroups story beats into one screen each, wide screens only; phones keep one column.
// ?layout=one shows the one-beat-per-screen page for comparison.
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

interface Group {
  kind: "duo" | "trio";
  match: (el: HTMLElement) => boolean;
  /** Grid order: a beat index into the matched beats, or -1 for a model cell. */
  cells: number[];
}

const GROUPS: Group[] = [
  { kind: "duo", match: (el) => el.dataset.formation === "agent-paths" && ["3", "6"].includes(el.dataset.focus ?? ""), cells: [0, -1, -1, 1] },
  { kind: "trio", match: (el) => el.dataset.formation === "pillars", cells: [-1, -1, -1, 0, 1, 2] },
];

export function applyTwoUp() {
  if (new URLSearchParams(location.search).get("layout") === "one" || innerWidth < 1024) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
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
    grid.className = `two-grid ${g.kind}`;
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
      grid.append(el);
    }
  }
}
