import "./studio.css";
import { watchReadout, type ReadRow } from "./debug";
import { clashes, queryOf, stack } from "./debug-params";
import { PARAMS, SECTIONS, type BootParam, type LiveParam, type ParamDef } from "./debug-registry";
import { DUST_RANGE, NAME_RANGE, SKY_RANGE, rebalance, type Locked, type ShareKey, type Shares } from "./formations/open-split";
import type { Studio } from "./studio";

const OPEN = "studio-open";
const SCROLL = "studio-y";
const SIDE = "studio-side";
const POLL_MS = 500;
/** A value set this small (with its default) reads better as buttons than as a dropdown. */
const SEGMENTS = 6;

const SPLIT_KEYS = new Set<string>(["skyshare", "nameshare", "dustshare"]);

let bound: Studio | null = null;

const urlOf = (q: URLSearchParams) => `${location.pathname}?${queryOf(q)}${location.hash}`;
const query = () => new URLSearchParams(location.search);
const isLive = (p: ParamDef): p is LiveParam => p.live === true;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] {
  const n = Object.assign(document.createElement(tag), props);
  if (cls) n.className = cls;
  return n;
}
const button = (cls: string, text: string, act: () => void) => {
  const b = el("button", cls, { type: "button", textContent: text });
  b.addEventListener("click", act);
  return b;
};
/** A native select in a wrapper that draws the chevron; the select stays the control. */
const selectBox = (sel: HTMLSelectElement) => {
  const w = el("span", "studio-select");
  w.append(sel);
  return w;
};

/** With `?debug`: a docked Studio tab and sheet; live controls apply through `studio` and mirror into the URL, boot-only ones reload. */
export async function mountStudio(studio: Studio, o: { go?: (url: string) => void } = {}): Promise<void> {
  // A restarted director hands over its new controls; the panel stays.
  bound = studio;
  if (document.querySelector(".studio")) return;
  const go = o.go ?? ((u: string) => location.assign(u));
  const y = sessionStorage.getItem(SCROLL);
  sessionStorage.removeItem(SCROLL);
  if (y) scrollTo(0, Number(y));

  const reload = (key: string, value: string | null) => {
    const { next, side } = stack(query(), key, value);
    sessionStorage.setItem(SCROLL, String(scrollY));
    if (side.length) sessionStorage.setItem(SIDE, side.map((x) => `${x.on ? "Turned on" : "Turned off"} ${x.key}: ${x.why}.`).join("\n"));
    go(urlOf(next));
  };
  const apply = (key: LiveParam["name"], value: string | null) => {
    bound![key].set(value);
    history.replaceState(history.state, "", urlOf(stack(query(), key, value).next));
    refresh();
  };
  /** What else a reload would switch, for the option's marker and tooltip. */
  const effect = (key: string, value: string | null) =>
    stack(query(), key, value)
      .side.map((x) => `${x.on ? "+" : "−"}${x.key}`)
      .join(" ");

  const box = el("div", "studio");
  const tab = el("button", "studio-tab", { type: "button", textContent: "Studio" });
  tab.setAttribute("aria-label", "Studio");
  tab.setAttribute("aria-expanded", "false");
  tab.setAttribute("aria-controls", "studio-panel");

  const sheet = el("div", "studio-sheet", { id: "studio-panel", hidden: true });
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-labelledby", "studio-title");
  const head = el("header", "studio-head");
  const close = button("studio-close", "", () => setOpen(false, true));
  close.setAttribute("aria-label", "Close Studio");
  head.append(el("h2", "", { id: "studio-title", textContent: "Studio" }), el("p", "", { textContent: "Changes apply live and stay in the link." }), close);
  const body = el("div", "studio-body");
  // Lenis and the pager cancel wheel/touch at window; the sheet keeps its own.
  body.dataset.lenisPrevent = "";
  for (const t of ["wheel", "touchmove"]) sheet.addEventListener(t, (e) => e.stopPropagation(), { passive: true });

  let timer = 0;
  const setOpen = (on: boolean, focusBack = false) => {
    tab.setAttribute("aria-expanded", String(on));
    sheet.hidden = !on;
    tab.hidden = on;
    sessionStorage.setItem(OPEN, on ? "1" : "0");
    clearInterval(timer);
    // External changes (Esc hands the pilot back, a show ends) only need showing while the sheet is open.
    if (on) {
      refresh();
      showRead(rows);
      timer = window.setInterval(refresh, POLL_MS);
    } else if (focusBack) tab.focus();
  };
  tab.addEventListener("click", () => {
    setOpen(true);
    close.focus();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || sheet.hidden) return;
    e.stopPropagation();
    setOpen(false, true);
  });

  const notes = [sessionStorage.getItem(SIDE) ?? "", ...clashes(query()).map((c) => `?${c.key} has no effect: ${c.why}.`)].filter(Boolean);
  sessionStorage.removeItem(SIDE);
  if (notes.length) body.append(el("p", "studio-note", { textContent: notes.join("\n") }));

  const syncs: (() => void)[] = [];
  const refresh = () => {
    if (!sheet.hidden) for (const s of syncs) s();
  };
  const label = (p: ParamDef, i: number) => p.labels?.[i] ?? (p.values as readonly string[])[i]!;

  const liveRow = (p: LiveParam) => {
    const key = p.name;
    const row = el("div", "studio-row", { title: p.description });
    const id = `studio-${key}`;
    const note = el("small", "studio-hint");
    let ctl: HTMLSelectElement | HTMLButtonElement | HTMLFieldSetElement | HTMLInputElement;
    let field: HTMLElement;
    const fixed = typeof p.values === "object" ? p.values : null;
    if (p.values === "flag") {
      const b = el("button", "studio-switch", { type: "button", id });
      const state = el("span");
      b.append(el("span", "studio-knob"), state);
      b.addEventListener("click", () => apply(key, b.getAttribute("aria-pressed") === "true" ? null : ""));
      ctl = field = b;
      syncs.push(() => {
        const on = bound![key].get() !== null;
        b.setAttribute("aria-pressed", String(on));
        state.textContent = on ? "On" : "Off";
      });
    } else if (p.values === "range" && p.range) {
      const r = p.range;
      const input = el("input", "studio-range", { type: "range", id, min: String(r.min), max: String(r.max), step: String(r.step), value: String(r.def) });
      input.addEventListener("input", () => apply(key, Number(input.value) === r.def ? null : input.value));
      ctl = field = input;
      // Not while dragging: a poll must not move the thumb under the pointer.
      syncs.push(() => {
        if (document.activeElement !== input) input.value = bound![key].get() ?? String(r.def);
      });
    } else if (fixed && fixed.length + 1 <= SEGMENTS && fixed.every((v) => v.length <= 6)) {
      const set = el("fieldset", "studio-seg");
      set.setAttribute("aria-labelledby", `${id}-name`);
      const opts: [string, string, string][] = [["", "Default", "Default"], ...fixed.map((v, i): [string, string, string] => [v, v, label(p, i)])];
      const btns = opts.map(([v, text, tip]) => {
        const b = button("", text, () => apply(key, v || null));
        b.dataset.value = v;
        b.title = tip;
        return b;
      });
      set.append(...btns);
      ctl = field = set;
      syncs.push(() => {
        const cur = bound![key].get() ?? "";
        for (const b of btns) b.setAttribute("aria-pressed", String(b.dataset.value === cur));
      });
    } else {
      const sel = el("select", "", { id });
      let shown = "";
      const fill = () => {
        const cur = bound![key].get();
        const vals: string[] = [...(fixed ?? bound![key].options?.() ?? [])];
        if (cur && !vals.includes(cur)) vals.push(cur);
        const sig = vals.join();
        if (sig === shown) return;
        shown = sig;
        sel.replaceChildren(new Option("Default", ""), ...vals.map((v, i) => new Option(fixed ? label(p, i) : v, v)));
      };
      sel.addEventListener("change", () => apply(key, sel.value || null));
      ctl = sel;
      field = selectBox(sel);
      // Not while it has focus: a poll must not move the choice under the keyboard.
      syncs.push(() => {
        if (document.activeElement === sel) return;
        fill();
        sel.value = bound![key].get() ?? "";
      });
    }
    ctl.dataset.param = key;
    const name = el(ctl instanceof HTMLFieldSetElement ? "span" : "label", "studio-name", { id: `${id}-name`, textContent: key });
    if (name instanceof HTMLLabelElement) name.htmlFor = id;
    row.append(name, field);
    if (p.again) {
      const a = button("studio-go", p.again, () => (bound![key].again?.(), refresh()));
      a.dataset.again = key;
      row.append(a);
      row.classList.add("has-go");
    }
    row.append(note);
    syncs.push(() => {
      const off = bound![key].off?.() ?? "";
      ctl.disabled = !!off;
      note.textContent = off || (bound![key].note?.() ?? "");
      note.hidden = !note.textContent;
    });
    return row;
  };

  /** Skyline, name and dust sliders that always sum to 100%; one lock pins a slider while the others trade. */
  const splitRow = () => {
    const parts: { k: ShareKey; key: LiveParam["name"]; label: string; r: { def: number; min: number; max: number; step: number } }[] = [
      { k: "sky", key: "skyshare", label: "skyline", r: SKY_RANGE },
      { k: "name", key: "nameshare", label: "name", r: NAME_RANGE },
      { k: "dust", key: "dustshare", label: "dust", r: DUST_RANGE },
    ];
    let locked: Locked = null;
    const shares = (): Shares => {
      const sky = Number(bound!.skyshare.get() ?? SKY_RANGE.def);
      const name = Number(bound!.nameshare.get() ?? NAME_RANGE.def);
      return { sky, name, dust: Math.max(0, Math.round((1 - sky - name) * 100) / 100) };
    };
    const group = el("div", "studio-split", { title: "Share of the opening screen's dots; the three always sum to 100%" });
    const paint: (() => void)[] = [];
    for (const { k, key, label: text, r } of parts) {
      const id = `studio-${key}`;
      const row = el("div", "studio-split-row");
      const input = el("input", "studio-range", { type: "range", id, min: String(r.min), max: String(r.max), step: String(r.step), value: String(r.def) });
      input.dataset.param = key;
      const pct = el("output", "studio-pct");
      pct.setAttribute("for", id);
      const lock = el("button", "studio-lock", { type: "button", textContent: "Lock" });
      lock.dataset.lock = k;
      lock.setAttribute("aria-label", `Lock ${text}`);
      lock.setAttribute("aria-pressed", "false");
      const show = () => {
        const cur = shares();
        if (document.activeElement !== input) input.value = String(cur[k]);
        pct.textContent = `${Math.round(cur[k] * 100)}%`;
        input.disabled = locked === k;
        lock.setAttribute("aria-pressed", String(locked === k));
      };
      paint.push(show);
      input.addEventListener("input", () => {
        const next = rebalance(shares(), k, Number(input.value), locked);
        for (const q of parts) apply(q.key, next[q.k] === q.r.def ? null : String(next[q.k]));
        input.value = String(next[k]);
        for (const f of paint) f();
      });
      lock.addEventListener("click", () => {
        locked = locked === k ? null : k;
        for (const f of paint) f();
      });
      row.append(el("label", "studio-name", { htmlFor: id, textContent: text }), input, pct, lock);
      group.append(row);
    }
    syncs.push(() => paint.forEach((f) => f()));
    return group;
  };

  const bootRow = (p: BootParam) => {
    const cur = query().get(p.name);
    const key = p.name;
    const row = el("label", "studio-boot", { title: `${p.description}. Reloads: ${p.bootOnly}.` });
    row.append(el("span", cur === null ? "studio-name" : "studio-name is-set", { textContent: `?${key}` }));
    if (p.values === "text") {
      const input = el("input", "studio-input", { type: "text", value: cur ?? "", placeholder: "default", enterKeyHint: "go" });
      input.dataset.param = key;
      input.addEventListener("keydown", (e) => e.key === "Enter" && reload(key, input.value.trim() || null));
      input.addEventListener("change", () => reload(key, input.value.trim() || null));
      row.append(input);
      return row;
    }
    const sel = el("select");
    sel.dataset.param = key;
    // A flag is "" when on, absent when off; the select's own value is "" for absent, so it needs a sentinel.
    const flag = p.values === "flag";
    const vals = flag ? ["on"] : (p.values as readonly string[]);
    const mk = (value: string, text: string, to: string | null) => {
      const fx = cur === (to ?? null) ? "" : effect(key, to);
      sel.add(Object.assign(new Option(fx ? `${text} ${fx}` : text, value), fx ? { title: `Also switches ${fx}` } : {}));
    };
    mk("", flag ? "off" : "default", null);
    vals.forEach((v, i) => mk(v, flag ? v : label(p, i), flag ? "" : v));
    sel.value = cur === null ? "" : flag ? "on" : cur;
    sel.addEventListener("change", () => reload(key, flag ? (sel.value === "on" ? "" : null) : sel.value || null));
    row.append(selectBox(sel));
    return row;
  };

  const section = (title: string, ...kids: HTMLElement[]) => {
    const sec = el("section", "studio-sec");
    sec.append(el("h3", "", { textContent: title }), ...kids);
    return sec;
  };
  for (const s of SECTIONS) {
    const live = PARAMS.filter((p): p is LiveParam => isLive(p) && p.section === s);
    const kids = live.flatMap((p) => (p.name === "skyshare" ? [splitRow()] : SPLIT_KEYS.has(p.name) ? [] : [liveRow(p)]));
    if (kids.length) body.append(section(s, ...kids));
  }

  // The engine readout: fixed label and value tracks so ticking numbers never shift their neighbours.
  const read = el("dl", "studio-read");
  const cells = new Map<string, HTMLElement>();
  let rows: readonly ReadRow[] = [];
  let shape = "";
  const showRead = (r: readonly ReadRow[]) => {
    const sig = r.map((x) => x.k).join();
    if (sig !== shape) {
      shape = sig;
      cells.clear();
      read.replaceChildren(
        ...r.map((x) => {
          const d = el("div", x.wide ? "wide" : "");
          const v = el("dd");
          cells.set(x.k, v);
          d.append(el("dt", "", { textContent: x.k }), v);
          return d;
        }),
      );
    }
    for (const x of r) cells.get(x.k)!.textContent = x.v;
  };
  watchReadout((r) => {
    rows = r;
    tab.dataset.fps = r.find((x) => x.k === "fps")?.v ?? "";
    if (!sheet.hidden) showRead(r);
  });
  body.append(section("Readout", read));

  const url = el("details", "studio-url");
  url.append(el("summary", "", { textContent: "URL params (reload)" }));
  const boot = PARAMS.filter((p): p is BootParam => !isLive(p) && p.page !== "dev");
  const bootRows = el("div", "studio-boots");
  bootRows.append(...boot.map(bootRow));
  const dev = PARAMS.filter((p) => p.page === "dev");
  const devList = el("p", "studio-dev", { textContent: "/dev only: " });
  devList.append(...dev.map((p) => el("code", "", { textContent: `?${p.name}`, title: `${p.description}${typeof p.values === "object" ? ` (${p.values.join(" | ")})` : ""}` })));
  url.append(el("p", "studio-hint", { textContent: "Read once at load; hover a row for why. +x or −x on a choice means it also turns x on or off." }), bootRows, devList);
  body.append(url);

  const foot = el("footer", "studio-foot");
  const copy = button("studio-ghost", "Copy link", () => {
    void navigator.clipboard?.writeText(location.href).then(() => (copy.textContent = "Copied"));
  });
  foot.append(copy, button("studio-ghost", "Reset all (reload)", () => go(`${location.pathname}?debug${location.hash}`)));

  for (const s of syncs) s();
  sheet.append(head, body, foot);
  box.append(tab, sheet);
  document.body.append(box);
  setOpen(sessionStorage.getItem(OPEN) === "1" || notes.length > 0);
}
