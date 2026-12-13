import { clashes, queryOf, stack } from "./debug-params";
import { GROUPS, PARAMS, type ParamDef } from "./debug-registry";

const OPEN = "debug-params-open";
const SCROLL = "debug-params-y";
const SIDE = "debug-params-side";

/** With `?debug`: a corner toggle, closed by default, listing every registry param; a click reloads with it, keeping the scroll place. */
export async function mountParamsMenu(): Promise<void> {
  const y = sessionStorage.getItem(SCROLL);
  sessionStorage.removeItem(SCROLL);
  if (y) scrollTo(0, Number(y));
  // The registry loads this chunk for the fly-by anyway.
  const { FLIGHT } = await import("./formations/chicago");
  // A restarted director mounts again; one menu is enough.
  if (document.querySelector(".debug-params")) return;
  const landmarks = FLIGHT.landmarks.map((l) => l.key);
  const q = new URLSearchParams(location.search);

  const go = (key: string, value: string | null) => {
    const { next, side } = stack(q, key, value);
    // A new intro is only seen from the top.
    if (key !== "intro") sessionStorage.setItem(SCROLL, String(scrollY));
    if (side.length) sessionStorage.setItem(SIDE, side.map((x) => `${x.on ? "Turned on" : "Turned off"} ${x.key}: ${x.why}.`).join("\n"));
    location.assign(`${location.pathname}?${queryOf(next)}${location.hash}`);
  };
  /** What else a click would switch, for the option's marker and tooltip. */
  const effect = (key: string, value: string | null) =>
    stack(q, key, value)
      .side.map((x) => `${x.on ? "+" : "−"}${x.key}`)
      .join(" ");

  const box = document.createElement("div");
  box.className = "debug-params";
  box.style.cssText = "position:fixed;right:8px;bottom:8px;z-index:10000;display:flex;flex-direction:column;align-items:flex-end;gap:6px;font:12px/1.4 ui-monospace,monospace;color:#e8e8e8";
  const sum = document.createElement("button");
  sum.type = "button";
  sum.textContent = "params";
  sum.setAttribute("aria-expanded", "false");
  sum.setAttribute("aria-controls", "debug-params-list");
  sum.style.cssText = "font:inherit;color:inherit;background:rgba(0,0,0,.82);border:1px solid #555;border-radius:6px;padding:3px 9px;cursor:pointer";
  const setOpen = (on: boolean) => {
    sum.setAttribute("aria-expanded", String(on));
    list.hidden = !on;
    sessionStorage.setItem(OPEN, on ? "1" : "0");
  };
  sum.addEventListener("click", () => setOpen(sum.getAttribute("aria-expanded") !== "true"));
  const list = document.createElement("div");
  list.id = "debug-params-list";
  list.style.cssText =
    "display:grid;gap:6px;width:min(480px,calc(100vw - 16px));max-height:calc(100vh - 64px);overflow:auto;overscroll-behavior:contain;padding:6px 8px;background:rgba(0,0,0,.82);border-radius:6px;font-size:11px;line-height:1.3";
  // Lenis and the pager cancel wheel/touch at window; the menu keeps its own.
  list.dataset.lenisPrevent = "";
  for (const t of ["wheel", "touchmove"]) list.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  list.hidden = true;
  const notes = [sessionStorage.getItem(SIDE) ?? "", ...clashes(q).map((c) => `?${c.key} has no effect: ${c.why}.`)].filter(Boolean);
  sessionStorage.removeItem(SIDE);
  if (notes.length) {
    const n = Object.assign(document.createElement("p"), { textContent: notes.join("\n") });
    n.style.cssText = "margin:0;white-space:pre-wrap;color:#ffc46b";
    list.append(n);
    // Say what changed even if the menu was closed.
    sessionStorage.setItem(OPEN, "1");
  }
  const legend = Object.assign(document.createElement("small"), { textContent: "+x / −x on a choice: it also turns x on / off" });
  legend.style.cssText = "color:#aaa";
  list.append(legend);
  const chip = (text: string, act: () => void) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
    b.style.cssText = btn;
    b.addEventListener("click", act);
    return b;
  };
  const field = "font:inherit;color:inherit;background:#222;border:1px solid #555;border-radius:3px;padding:1px 3px;min-width:0;cursor:pointer";
  const btn = field + ";padding:2px 7px";

  const row = (p: ParamDef) => {
    const cur = q.get(p.name);
    const key = p.name;
    const el = document.createElement("label");
    el.title = p.description;
    el.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);align-items:center;gap:6px";
    const name = Object.assign(document.createElement("span"), { textContent: `?${key}` });
    name.style.cssText = `overflow:hidden;text-overflow:ellipsis;white-space:nowrap${cur === null ? "" : ";color:#9fe3a0"}`;
    el.append(name);
    if (p.values === "text") {
      const input = Object.assign(document.createElement("input"), { type: "text", value: cur ?? "", placeholder: "default", enterKeyHint: "go" });
      input.style.cssText = field + ";cursor:text";
      input.addEventListener("keydown", (e) => e.key === "Enter" && go(key, input.value.trim() || null));
      input.addEventListener("change", () => go(key, input.value.trim() || null));
      el.append(input);
      return el;
    }
    const sel = document.createElement("select");
    sel.style.cssText = field;
    // A flag is "" when on, absent when off; the select's own value is "" for absent, so it needs a sentinel.
    const flag = p.values === "flag";
    const vals = flag ? ["on"] : p.values === "landmarks" ? landmarks : p.values;
    const mk = (value: string, label: string, to: string | null) => {
      const fx = cur === (to ?? null) ? "" : effect(key, to);
      sel.add(Object.assign(new Option(fx ? `${label} ${fx}` : label, value), fx ? { title: `Also switches ${fx}` } : {}));
    };
    mk("", flag ? "off" : "default", null);
    for (const v of vals) mk(v, v, flag ? "" : v);
    sel.value = cur === null ? "" : flag ? "on" : cur;
    sel.addEventListener("change", () => go(key, flag ? (sel.value === "on" ? "" : null) : sel.value || null));
    el.append(sel);
    return el;
  };
  for (const g of GROUPS) {
    const title = Object.assign(document.createElement("strong"), { textContent: g });
    title.style.cssText = "border-bottom:1px solid #444;margin-bottom:4px";
    const params = PARAMS.filter((p) => p.group === g);
    const body = document.createElement("div");
    if (params.every((p) => p.page === "dev")) {
      // Only meaningful on /dev, so just names; the description is the tooltip.
      body.style.cssText = "display:flex;flex-wrap:wrap;gap:2px 8px;color:#aaa";
      body.append(...params.map((p) => Object.assign(document.createElement("span"), { textContent: `?${p.name}`, title: `${p.description}${typeof p.values === "object" ? ` (${p.values.join(" | ")})` : ""}` })));
    } else {
      body.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:3px 14px";
      body.append(...params.map(row));
    }
    const sec = document.createElement("section");
    sec.append(title, body);
    list.append(sec);
  }

  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  bar.append(chip("Reset all", () => location.assign(`${location.pathname}?debug${location.hash}`)));
  const copy = chip("Copy link", () => {
    void navigator.clipboard?.writeText(location.href).then(() => (copy.textContent = "Copied"));
  });
  bar.append(copy);
  list.append(bar);
  box.append(list, sum);
  setOpen(sessionStorage.getItem(OPEN) === "1" || notes.length > 0);
  document.body.append(box);
  // Sits on top of the live panel, whose height changes with what it shows.
  const panel = document.querySelector<HTMLElement>(".debug-panel");
  if (panel) {
    const place = () => {
      const b = panel.offsetHeight ? panel.offsetHeight + 16 : 8;
      box.style.bottom = `${b}px`;
    };
    new ResizeObserver(place).observe(panel);
    place();
  }
}
