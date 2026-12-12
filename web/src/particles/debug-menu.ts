import { INTROS } from "./intro";

interface Param {
  key: string;
  label: string;
  hint: string;
  /** Choices; "" = the default (flag left out). Absent = a free text field; "flag" = present or not. */
  options?: string[] | "flag";
}

const PARAMS = (landmarks: string[]): Param[] => [
  { key: "debug", label: "Debug panel", hint: "Live engine numbers, bottom right (keeps this menu)", options: "flag" },
  { key: "intro", label: "Intro", hint: "Landing animation; default is random (Santa in December)", options: ["", ...INTROS] },
  { key: "morph", label: "Scroll transition", hint: "Pins one style; default rotates and scans when the art changes sides", options: ["", "print", "siphon", "scan"] },
  { key: "dots", label: "Particle grid", hint: "Pins the particle count (side²); default follows the GPU tier", options: ["", "512", "320", "192"] },
  { key: "skyline", label: "Skyline data", hint: "packed = the smaller skyline file", options: ["", "packed"] },
  { key: "fly", label: "Fly-by opener", hint: "Opens the Chicago route at this landmark; default plans a route", options: ["", ...landmarks] },
  { key: "pilot", label: "Pilot", hint: "Hand-flown camera on the fly-by from load", options: "flag" },
  { key: "cam", label: "Pilot start", hint: "e,n,h,heading,pitch (plan metres, degrees); needs Pilot" },
];

/** With `?debug`: a menu of every story URL flag; Apply reloads with the picked ones. */
export async function mountParamsMenu(): Promise<void> {
  // The registry loads this chunk for the fly-by anyway.
  const { FLIGHT } = await import("./formations/chicago");
  // A restarted director mounts again; one menu is enough.
  if (document.querySelector(".debug-params")) return;
  const params = PARAMS(FLIGHT.landmarks.map((l) => l.key));
  const q = new URLSearchParams(location.search);

  const box = document.createElement("details");
  box.className = "debug-params";
  box.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:10000;max-width:min(360px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;" +
    "font:12px/1.4 ui-monospace,monospace;color:#e8e8e8;background:rgba(0,0,0,.82);border-radius:6px;padding:6px 10px";
  const sum = document.createElement("summary");
  sum.textContent = "params";
  sum.style.cssText = "cursor:pointer;padding:2px 0";
  const form = document.createElement("form");
  form.style.cssText = "display:grid;gap:8px;margin:8px 0 4px";
  const css = "font:inherit;color:inherit;background:#222;border:1px solid #555;border-radius:4px;padding:3px 4px";

  for (const p of params) {
    const row = document.createElement("label");
    row.style.cssText = "display:grid;gap:2px";
    const head = document.createElement("span");
    head.textContent = `${p.label}  ?${p.key}`;
    let input: HTMLInputElement | HTMLSelectElement;
    if (p.options === "flag") {
      input = Object.assign(document.createElement("input"), { type: "checkbox", checked: q.has(p.key) || p.key === "debug" });
      head.prepend(input);
      head.style.cssText = "display:flex;gap:6px;align-items:center";
    } else if (p.options) {
      const sel = document.createElement("select");
      for (const o of p.options) sel.append(new Option(o || "default", o));
      sel.value = q.get(p.key) ?? "";
      input = sel;
    } else input = Object.assign(document.createElement("input"), { type: "text", value: q.get(p.key) ?? "", placeholder: "120,-271,70,90,-14" });
    input.name = p.key;
    if (input.type !== "checkbox") input.style.cssText = css;
    const hint = document.createElement("small");
    hint.textContent = p.hint;
    hint.style.cssText = "color:#aaa";
    row.append(head, ...(input.type === "checkbox" ? [] : [input]), hint);
    form.append(row);
  }

  const next = () => {
    const out = new URLSearchParams();
    for (const p of params) {
      const el = form.elements.namedItem(p.key) as HTMLInputElement | HTMLSelectElement;
      if (el instanceof HTMLInputElement && el.type === "checkbox") {
        if (el.checked) out.set(p.key, "");
      } else if (el.value.trim()) out.set(p.key, el.value.trim());
    }
    // Bare flags read better as ?debug than ?debug=.
    return `${location.pathname}?${out.toString().replace(/=(?=&|$)/g, "")}${location.hash}`;
  };
  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  const button = (text: string, act: () => void) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
    b.style.cssText = css + ";cursor:pointer";
    b.addEventListener("click", act);
    bar.append(b);
    return b;
  };
  button("Apply", () => location.assign(next()));
  button("Reset", () => location.assign(`${location.pathname}?debug${location.hash}`));
  const copy = button("Copy link", () => {
    void navigator.clipboard?.writeText(new URL(next(), location.href).href).then(() => (copy.textContent = "Copied"));
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    location.assign(next());
  });
  form.append(bar);
  box.append(sum, form);
  document.body.append(box);
}
