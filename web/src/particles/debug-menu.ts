import { clashes, queryOf, stack } from "./debug-params";
import { INTROS } from "./intro";

interface Param {
  key: string;
  label: string;
  hint: string;
  /** Choices; "" = the default (flag left out). Absent = a free text field; "flag" = present or not. */
  options?: string[] | "flag";
}

const PARAMS = (landmarks: string[]): Param[] => [
  { key: "debug", label: "Debug panel", hint: "Live engine numbers, bottom right; off hides this menu too", options: "flag" },
  { key: "intro", label: "Intro", hint: "Landing animation; default is random (Santa in December)", options: ["", ...INTROS] },
  { key: "morph", label: "Scroll transition", hint: "Pins one style; default rotates and scans when the art changes sides", options: ["", "print", "siphon", "scan", "traces", "lattice", "reels"] },
  { key: "pillar", label: "Agents shape", hint: "Spike: replaces the waterfall on Agents you can check", options: ["", "console", "dashboard", "circuit"] },
  { key: "dots", label: "Particle grid", hint: "Pins the particle count (side²); default follows the GPU tier", options: ["", "512", "320", "192"] },
  { key: "skyline", label: "Skyline data", hint: "packed = the smaller skyline file", options: ["", "packed"] },
  { key: "fly", label: "Fly-by opener", hint: "Opens the Chicago route at this landmark; default plans a route", options: ["", ...landmarks] },
  { key: "pilot", label: "Pilot", hint: "Hand-flown camera on the fly-by from load", options: "flag" },
  { key: "cam", label: "Pilot start", hint: "e,n,h,heading,pitch (plan metres, degrees); needs Pilot" },
];

const OPEN = "debug-params-open";
const SCROLL = "debug-params-y";
const SIDE = "debug-params-side";

/** With `?debug`: every story URL flag as chips; a click reloads with it, keeping the menu open and the scroll place. */
export async function mountParamsMenu(): Promise<void> {
  const y = sessionStorage.getItem(SCROLL);
  sessionStorage.removeItem(SCROLL);
  if (y) scrollTo(0, Number(y));
  // The registry loads this chunk for the fly-by anyway.
  const { FLIGHT } = await import("./formations/chicago");
  // A restarted director mounts again; one menu is enough.
  if (document.querySelector(".debug-params")) return;
  const params = PARAMS(FLIGHT.landmarks.map((l) => l.key));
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

  const box = document.createElement("details");
  box.className = "debug-params";
  box.open = sessionStorage.getItem(OPEN) === "1";
  box.addEventListener("toggle", () => sessionStorage.setItem(OPEN, box.open ? "1" : "0"));
  box.style.cssText =
    "position:fixed;right:8px;bottom:8px;z-index:10000;max-width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;" +
    "font:12px/1.4 ui-monospace,monospace;color:#e8e8e8;background:rgba(0,0,0,.82);border-radius:6px;padding:6px 10px";
  const sum = document.createElement("summary");
  sum.textContent = "params";
  sum.style.cssText = "cursor:pointer;padding:2px 0";
  const list = document.createElement("div");
  list.style.cssText = "display:grid;gap:10px;margin:8px 0 4px";
  const notes = [sessionStorage.getItem(SIDE) ?? "", ...clashes(q).map((c) => `?${c.key} has no effect: ${c.why}.`)].filter(Boolean);
  sessionStorage.removeItem(SIDE);
  if (notes.length) {
    const n = Object.assign(document.createElement("p"), { textContent: notes.join("\n") });
    n.style.cssText = "margin:0;white-space:pre-wrap;color:#ffc46b";
    list.append(n);
    // Say what changed even if the menu was closed.
    box.open = true;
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

  for (const p of params) {
    const row = document.createElement("div");
    row.style.cssText = "display:grid;gap:4px";
    const head = document.createElement("span");
    head.textContent = `${p.label}  ?${p.key}`;
    const chips = document.createElement("div");
    chips.style.cssText = "display:flex;gap:4px;flex-wrap:wrap";
    const cur = q.get(p.key);
    if (p.options === "flag") {
      chips.append(
        chip("on", cur !== null, () => cur === null && go(p.key, ""), effect(p.key, "")),
        chip("off", cur === null, () => cur !== null && go(p.key, null), effect(p.key, null)),
      );
    } else if (p.options) {
      for (const o of p.options) chips.append(chip(o || "default", (cur ?? "") === o, () => (cur ?? "") !== o && go(p.key, o || null), effect(p.key, o || null)));
    } else {
      const field = Object.assign(document.createElement("input"), { type: "text", value: cur ?? "", placeholder: "120,-271,70,90,-14", enterKeyHint: "go" });
      field.setAttribute("aria-label", p.label);
      field.style.cssText = css + ";cursor:text;flex:1";
      field.addEventListener("keydown", (e) => e.key === "Enter" && go(p.key, field.value.trim() || null));
      chips.append(field, chip("set", false, () => go(p.key, field.value.trim() || null), effect(p.key, "x")));
    }
    const hint = document.createElement("small");
    hint.textContent = p.hint;
    hint.style.cssText = "color:#aaa";
    row.append(head, chips, hint);
    list.append(row);
  }

  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  bar.append(chip("Reset all", false, () => location.assign(`${location.pathname}?debug${location.hash}`)));
  const copy = chip("Copy link", false, () => {
    void navigator.clipboard?.writeText(location.href).then(() => (copy.textContent = "Copied"));
  });
  bar.append(copy);
  list.append(bar);
  box.append(sum, list);
  document.body.append(box);
  // Sits on top of the live panel, whose height changes with what it shows.
  const panel = document.querySelector<HTMLElement>(".debug-panel");
  if (panel) {
    const place = () => {
      const b = panel.offsetHeight ? panel.offsetHeight + 16 : 8;
      box.style.bottom = `${b}px`;
      box.style.maxHeight = `calc(100vh - ${b + 8}px)`;
    };
    new ResizeObserver(place).observe(panel);
    place();
  }
}
