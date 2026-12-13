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
  /** What else a click would switch, for the chip's marker and tooltip. */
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
    "display:grid;gap:8px;width:min(360px,calc(100vw - 16px));max-height:min(60vh,calc(100vh - 64px));overflow:auto;padding:8px 10px;background:rgba(0,0,0,.82);border-radius:6px";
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
  const css = "font:inherit;color:inherit;background:#222;border:1px solid #555;border-radius:4px;padding:2px 7px;cursor:pointer";
  const chip = (text: string, on: boolean, act: () => void, fx = "") => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: fx && !on ? `${text} ${fx}` : text });
    if (fx && !on) b.title = `Also switches ${fx}`;
    b.style.cssText = css + (on ? ";background:#e8e8e8;color:#111;border-color:#e8e8e8" : "");
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", act);
    return b;
  };

  const row = (p: ParamDef) => {
    const el = document.createElement("div");
    el.style.cssText = "display:grid;gap:3px";
    const cur = q.get(p.name);
    const head = document.createElement("span");
    head.textContent = `?${p.name}  ${cur === null ? "off" : cur === "" ? "on" : cur}`;
    head.style.cssText = cur === null ? "" : "color:#9fe3a0";
    const hint = document.createElement("small");
    hint.textContent = `${p.description}${typeof p.values === "object" && p.page === "dev" ? ` (${p.values.join(" | ")})` : ""}`;
    hint.style.cssText = "color:#aaa";
    el.append(head, hint);
    if (p.page === "dev") return el;
    const chips = document.createElement("div");
    chips.style.cssText = "display:flex;gap:4px;flex-wrap:wrap";
    const key = p.name;
    if (p.values === "flag") {
      chips.append(
        chip("on", cur !== null, () => cur === null && go(key, ""), effect(key, "")),
        chip("off", cur === null, () => cur !== null && go(key, null), effect(key, null)),
      );
    } else if (p.values === "text") {
      const field = Object.assign(document.createElement("input"), { type: "text", value: cur ?? "", placeholder: "120,-271,70,90,-14", enterKeyHint: "go" });
      field.setAttribute("aria-label", p.name);
      field.style.cssText = css + ";cursor:text;flex:1";
      field.addEventListener("keydown", (e) => e.key === "Enter" && go(key, field.value.trim() || null));
      chips.append(field, chip("set", false, () => go(key, field.value.trim() || null), effect(key, "x")));
    } else {
      const vals = p.values === "landmarks" ? landmarks : p.values;
      for (const o of ["", ...vals]) chips.append(chip(o || "default", (cur ?? "") === o, () => (cur ?? "") !== o && go(key, o || null), effect(key, o || null)));
    }
    el.append(chips);
    return el;
  };
  for (const g of GROUPS) {
    const title = Object.assign(document.createElement("strong"), { textContent: g });
    title.style.cssText = "border-bottom:1px solid #444;padding-top:4px";
    list.append(title, ...PARAMS.filter((p) => p.group === g).map(row));
  }

  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  bar.append(chip("Reset all", false, () => location.assign(`${location.pathname}?debug${location.hash}`)));
  const copy = chip("Copy link", false, () => {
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
