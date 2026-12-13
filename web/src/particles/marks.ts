/**
 * Writes `aria-current="step"` on the timeline's act and beat links, only for what changed.
 * `measure` reads the act rows (resize only); `mark` scrolls the list from that cache.
 */
export function createMarker(
  nav: HTMLElement | null,
  actIds: string[],
  beats: { act: number; anchor: string; el?: HTMLElement }[],
): { mark: (beat: number) => void; measure: () => void } {
  const actsList = nav?.querySelector<HTMLElement>("ol.acts") ?? null;
  const find = (sel: string) => [...(nav?.querySelectorAll<HTMLElement>(sel) ?? [])];
  const actLinks = actIds.map((id) => find(`a.act-link[href="#${CSS.escape(id)}"]`));
  const tickLinks = beats.map((b) => find(`.ticks a[href="#${CSS.escape(b.anchor)}"]`));
  // Beats grouped onto one screen (two-up, deck) keep only the lead's tick: one tick per screen.
  for (const s of document.querySelectorAll("article[data-group], section.deck")) {
    for (const m of [...s.querySelectorAll<HTMLElement>(".two-cell, .deck-card")].slice(1)) {
      const id = m.id || m.closest("section.act")?.id;
      if (id) for (const a of find(`.ticks a[href="#${CSS.escape(id)}"]`)) a.closest("li")!.hidden = true;
    }
  }
  // Deck cards stay separate beats; their hidden ticks hand the mark to the lead's.
  const screenOf = (i: number) => beats[i]!.el?.closest("section.deck") ?? null;
  for (let i = 1; i < beats.length; i++) {
    const s = screenOf(i);
    if (s && s === screenOf(i - 1)) tickLinks[i] = tickLinks[i - 1]!;
  }
  let markedAct = -1;
  let markedBeat = -1;
  let rows: ({ top: number; bottom: number } | null)[] = [];
  let listH = 0;
  const measure = () => {
    rows = actLinks.map((links) => {
      const li = links[0]?.closest("li");
      return li ? { top: li.offsetTop, bottom: li.offsetTop + li.offsetHeight } : null;
    });
    listH = actsList?.clientHeight ?? 0;
  };
  const mark = (beat: number) => {
    const b = beats[beat]!;
    if (markedAct >= 0 && markedAct !== b.act) for (const a of actLinks[markedAct]!) a.removeAttribute("aria-current");
    if (markedBeat >= 0 && markedBeat !== beat) for (const a of tickLinks[markedBeat]!) a.removeAttribute("aria-current");
    if (markedBeat !== beat) for (const a of tickLinks[beat]!) a.setAttribute("aria-current", "step");
    markedBeat = beat;
    if (markedAct === b.act) return;
    for (const a of actLinks[b.act]!) a.setAttribute("aria-current", "step");
    markedAct = b.act;
    // Adjust the list's own scroll; scrollIntoView would also scroll the page.
    const row = rows[b.act];
    if (actsList && row && listH) {
      if (row.top < actsList.scrollTop) actsList.scrollTop = row.top - 8;
      else if (row.bottom > actsList.scrollTop + listH) actsList.scrollTop = row.bottom - listH + 8;
    }
  };
  return { mark, measure };
}
