import { clashes, queryOf, stack } from "./debug-params";
import { PARAMS, SECTIONS, type BootParam, type LiveParam, type ParamDef } from "./debug-registry";
import type { Studio } from "./studio";

const OPEN = "studio-open";
const SCROLL = "studio-y";
const SIDE = "studio-side";
const POLL_MS = 500;

let bound: Studio | null = null;

const urlOf = (q: URLSearchParams) => `${location.pathname}?${queryOf(q)}${location.hash}`;
const query = () => new URLSearchParams(location.search);
const isLive = (p: ParamDef): p is LiveParam => p.live === true;

const FIELD = "font:inherit;color:inherit;background:#222;border:1px solid #555;border-radius:3px;padding:1px 3px;min-width:0;cursor:pointer";
const BTN = FIELD + ";padding:2px 7px";

/** With `?debug`: a corner "Studio" toggle; live controls apply through `studio` and mirror into the URL, boot-only ones reload. */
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

  const box = document.createElement("div");
  box.className = "studio";
  box.style.cssText =
    "position:fixed;right:8px;bottom:8px;z-index:10000;display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-height:calc(100vh - 16px);font:12px/1.4 ui-monospace,monospace;color:#e8e8e8";
  const toggle = Object.assign(document.createElement("button"), { type: "button", textContent: "Studio" });
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "studio-panel");
  toggle.style.cssText = "flex:none;font:inherit;color:inherit;background:rgba(0,0,0,.82);border:1px solid #555;border-radius:6px;padding:3px 9px;cursor:pointer";
  const panel = document.createElement("div");
  panel.id = "studio-panel";
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "Studio");
  panel.style.cssText =
    "display:grid;gap:8px;width:min(420px,calc(100vw - 16px));min-height:0;flex:0 1 auto;overflow:auto;overscroll-behavior:contain;padding:6px 8px;background:rgba(0,0,0,.86);border-radius:6px;font-size:11px;line-height:1.3";
  // Lenis and the pager cancel wheel/touch at window; the panel keeps its own.
  panel.dataset.lenisPrevent = "";
  for (const t of ["wheel", "touchmove"]) panel.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  panel.hidden = true;

  let timer = 0;
  const setOpen = (on: boolean) => {
    toggle.setAttribute("aria-expanded", String(on));
    panel.hidden = !on;
    sessionStorage.setItem(OPEN, on ? "1" : "0");
    clearInterval(timer);
    // External changes (Esc hands the pilot back, a show ends) only need showing while the panel is open.
    if (on) {
      refresh();
      timer = window.setInterval(refresh, POLL_MS);
    }
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hidden) return;
    setOpen(false);
    toggle.focus();
  });

  const notes = [sessionStorage.getItem(SIDE) ?? "", ...clashes(query()).map((c) => `?${c.key} has no effect: ${c.why}.`)].filter(Boolean);
  sessionStorage.removeItem(SIDE);
  if (notes.length) {
    const n = Object.assign(document.createElement("p"), { textContent: notes.join("\n") });
    n.style.cssText = "margin:0;white-space:pre-wrap;color:#ffc46b";
    panel.append(n);
  }

  const syncs: (() => void)[] = [];
  const refresh = () => {
    if (!panel.hidden) for (const s of syncs) s();
  };
  const label = (p: ParamDef, i: number) => p.labels?.[i] ?? (p.values as readonly string[])[i]!;

  const liveRow = (p: LiveParam) => {
    const key = p.name;
    const el = document.createElement("div");
    el.title = p.description;
    el.style.cssText = "display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.4fr) auto;align-items:center;gap:4px 6px";
    const id = `studio-${key}`;
    const name = Object.assign(document.createElement("label"), { textContent: key, htmlFor: id });
    const note = document.createElement("small");
    note.style.cssText = "grid-column:1/-1;color:#9a9a9a;min-height:0";
    let ctl: HTMLSelectElement | HTMLButtonElement;
    if (p.values === "flag") {
      const b = Object.assign(document.createElement("button"), { type: "button", id });
      b.style.cssText = BTN;
      b.addEventListener("click", () => apply(key, b.getAttribute("aria-pressed") === "true" ? null : ""));
      ctl = b;
      syncs.push(() => {
        const on = bound![key].get() !== null;
        b.setAttribute("aria-pressed", String(on));
        b.textContent = on ? "on" : "off";
      });
    } else {
      const sel = Object.assign(document.createElement("select"), { id });
      sel.style.cssText = FIELD;
      const fixed = typeof p.values === "object" ? p.values : null;
      let shown = "";
      const fill = () => {
        const cur = bound![key].get();
        const vals: string[] = [...(fixed ?? bound![key].options?.() ?? [])];
        if (cur && !vals.includes(cur)) vals.push(cur);
        const sig = vals.join();
        if (sig === shown) return;
        shown = sig;
        sel.replaceChildren(new Option("default", ""), ...vals.map((v, i) => new Option(fixed ? label(p, i) : v, v)));
      };
      sel.addEventListener("change", () => apply(key, sel.value || null));
      ctl = sel;
      // Not while it has focus: a poll must not move the choice under the keyboard.
      syncs.push(() => {
        if (document.activeElement === sel) return;
        fill();
        sel.value = bound![key].get() ?? "";
      });
    }
    ctl.dataset.param = key;
    el.append(name, ctl);
    if (p.again) {
      const a = Object.assign(document.createElement("button"), { type: "button", textContent: p.again });
      a.dataset.again = key;
      a.style.cssText = BTN;
      a.addEventListener("click", () => (bound![key].again?.(), refresh()));
      el.append(a);
    } else el.append(document.createElement("span"));
    el.append(note);
    syncs.push(() => {
      const off = bound![key].off?.() ?? "";
      ctl.disabled = !!off;
      note.textContent = off || (bound![key].note?.() ?? "");
      note.hidden = !note.textContent;
    });
    return el;
  };

  const bootRow = (p: BootParam) => {
    const cur = query().get(p.name);
    const key = p.name;
    const el = document.createElement("label");
    el.title = `${p.description}. Reloads: ${p.bootOnly}.`;
    el.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);align-items:center;gap:6px";
    const name = Object.assign(document.createElement("span"), { textContent: `?${key}` });
    name.style.cssText = `overflow:hidden;text-overflow:ellipsis;white-space:nowrap${cur === null ? "" : ";color:#9fe3a0"}`;
    el.append(name);
    if (p.values === "text") {
      const input = Object.assign(document.createElement("input"), { type: "text", value: cur ?? "", placeholder: "default", enterKeyHint: "go" });
      input.dataset.param = key;
      input.style.cssText = FIELD + ";cursor:text";
      input.addEventListener("keydown", (e) => e.key === "Enter" && reload(key, input.value.trim() || null));
      input.addEventListener("change", () => reload(key, input.value.trim() || null));
      el.append(input);
      return el;
    }
    const sel = document.createElement("select");
    sel.dataset.param = key;
    sel.style.cssText = FIELD;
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
    el.append(sel);
    return el;
  };

  const heading = (text: string) => {
    const t = Object.assign(document.createElement("strong"), { textContent: text });
    t.style.cssText = "display:block;border-bottom:1px solid #444;margin-bottom:4px";
    return t;
  };
  for (const s of SECTIONS) {
    const live = PARAMS.filter((p): p is LiveParam => isLive(p) && p.section === s);
    if (!live.length) continue;
    const sec = document.createElement("section");
    const body = document.createElement("div");
    body.style.cssText = "display:grid;gap:4px";
    body.append(...live.map(liveRow));
    sec.append(heading(s), body);
    panel.append(sec);
  }

  const url = document.createElement("details");
  url.className = "studio-url";
  const sum = Object.assign(document.createElement("summary"), { textContent: "URL params (reload)" });
  sum.style.cssText = "cursor:pointer;color:#ccc";
  url.append(sum);
  const legend = Object.assign(document.createElement("small"), { textContent: "Read once at load; the tooltip says why. +x / −x on a choice: it also turns x on / off" });
  legend.style.cssText = "display:block;color:#aaa;margin:4px 0";
  const boot = PARAMS.filter((p): p is BootParam => !isLive(p) && p.page !== "dev");
  const rows = document.createElement("div");
  rows.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:3px 14px";
  rows.append(...boot.map(bootRow));
  const dev = PARAMS.filter((p) => p.page === "dev");
  const devList = document.createElement("div");
  devList.style.cssText = "display:flex;flex-wrap:wrap;gap:2px 8px;color:#aaa;margin-top:6px";
  devList.append(
    Object.assign(document.createElement("span"), { textContent: "/dev only:" }),
    ...dev.map((p) => Object.assign(document.createElement("span"), { textContent: `?${p.name}`, title: `${p.description}${typeof p.values === "object" ? ` (${p.values.join(" | ")})` : ""}` })),
  );
  url.append(legend, rows, devList);
  panel.append(url);

  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  const chip = (text: string, act: () => void) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
    b.style.cssText = BTN;
    b.addEventListener("click", act);
    return b;
  };
  const copy = chip("Copy link", () => {
    void navigator.clipboard?.writeText(location.href).then(() => (copy.textContent = "Copied"));
  });
  bar.append(copy, chip("Reset all (reload)", () => go(`${location.pathname}?debug${location.hash}`)));
  panel.append(bar);

  // The live readout joins the box, so the panel and it stack instead of overlapping.
  const readout = document.querySelector<HTMLElement>(".debug-panel");
  if (readout) {
    readout.style.position = "static";
    readout.style.flex = "none";
    readout.style.maxWidth = "calc(100vw - 16px)";
    readout.style.overflow = "hidden";
  }
  for (const s of syncs) s();
  box.append(panel, ...(readout ? [readout] : []), toggle);
  document.body.append(box);
  setOpen(sessionStorage.getItem(OPEN) === "1" || notes.length > 0);
}
