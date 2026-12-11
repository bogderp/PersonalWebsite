// `?pilot`: the owner flies the fly-by camera by hand and copies a `?cam=` link that reproduces the shot headless.
import type { V3 } from "./flight";

/** Metres per local unit across and up, the ground's local y, and the plan point at the local origin. */
export interface Metres {
  across: number;
  up: number;
  ground: number;
  origin: [number, number];
}

export interface Pilot {
  /** Writes eye and aim (local units); false until the formation's scale is known. */
  pose(dt: number, m: Metres | undefined, eye: V3, aim: V3): boolean;
  hud(): string;
}

const HELP = "WASD move  E/Q up/down  drag or arrows look  wheel speed  C copy link  H hide copy";
const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]");

/** Null unless the page has `?pilot`; `?cam=e,n,h,heading,pitch` (plan metres, degrees) sets the start pose. */
export function createPilot(signal: AbortSignal, active: () => boolean): Pilot | null {
  const q = new URLSearchParams(location.search);
  if (!q.has("pilot")) return null;
  // Default: across Michigan Avenue from the Art Institute's steps, looking east.
  const c = (q.get("cam") ?? "").split(",").map(Number);
  let [e, n, h, hdg, pitch] = (c.length === 5 && c.every(Number.isFinite) ? c : [120, -271, 70, 90, -14]) as [number, number, number, number, number];
  let speed = 40;
  let copied = "";
  const keys = new Set<string>();
  let drag: [number, number] | null = null;

  const opts = { capture: true, signal };
  // Capture phase, so the pager and smooth scroll never see the pilot's keys and wheel.
  addEventListener(
    "keydown",
    (ev) => {
      if (!active() || typing(ev.target) || ev.metaKey || ev.ctrlKey) return;
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (k === "c") void copy();
      else if (k === "h") {
        const main = document.querySelector<HTMLElement>("main");
        if (main) main.style.visibility = main.style.visibility ? "" : "hidden";
      }
      else keys.add(k);
      ev.preventDefault();
      ev.stopImmediatePropagation();
    },
    opts,
  );
  addEventListener("keyup", (ev) => keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key), opts);
  addEventListener("blur", () => keys.clear(), { signal });
  addEventListener(
    "wheel",
    (ev) => {
      if (!active() || typing(ev.target)) return;
      speed = Math.min(400, Math.max(5, speed * (ev.deltaY > 0 ? 0.9 : 1.1)));
      ev.preventDefault();
      ev.stopImmediatePropagation();
    },
    { ...opts, passive: false },
  );
  addEventListener("pointerdown", (ev) => {
    if (!active() || ev.button !== 0 || (ev.target as Element).closest?.("a, button, input, textarea, select, label")) return;
    drag = [ev.clientX, ev.clientY];
  }, opts);
  addEventListener("pointermove", (ev) => {
    if (!drag) return;
    hdg += (ev.clientX - drag[0]) * 0.15;
    pitch = Math.max(-85, Math.min(60, pitch - (ev.clientY - drag[1]) * 0.15));
    drag = [ev.clientX, ev.clientY];
  }, opts);
  addEventListener("pointerup", () => (drag = null), opts);

  const link = () => {
    const u = new URL(location.href);
    u.searchParams.set("cam", [e, n, h, hdg, pitch].map((v) => v.toFixed(1)).join(","));
    return u.toString();
  };
  async function copy() {
    const url = link();
    console.info("pilot shot:", url);
    try {
      await navigator.clipboard.writeText(url);
      copied = "copied";
    } catch {
      copied = "copy failed: see console";
    }
    setTimeout(() => (copied = ""), 2500);
  }

  return {
    pose(dt, m, eye, aim) {
      if (!m) return false;
      const k = (a: string, b?: string) => (keys.has(a) || (b ? keys.has(b) : false) ? 1 : 0);
      hdg += (k("ArrowRight") - k("ArrowLeft")) * 60 * dt;
      pitch = Math.max(-85, Math.min(60, pitch + (k("ArrowUp") - k("ArrowDown")) * 40 * dt));
      const fwd = k("w") - k("s");
      const side = k("d") - k("a");
      const rise = k("e") - k("q");
      const a = (hdg * Math.PI) / 180;
      const [fe, fn] = [Math.sin(a), Math.cos(a)];
      e += (fe * fwd + fn * side) * speed * dt;
      n += (fn * fwd - fe * side) * speed * dt;
      h = Math.max(2, h + rise * speed * dt);
      const p = (pitch * Math.PI) / 180;
      const toL = (pe: number, pn: number, ph: number, o: V3) => {
        o[0] = (pn - m.origin[1]) / m.across;
        o[1] = m.ground + ph / m.up;
        o[2] = (pe - m.origin[0]) / m.across;
      };
      toL(e, n, h, eye);
      // Aim 100 m ahead, so the view's tilt is true in metres despite the city's vertical stretch.
      toL(e + fe * Math.cos(p) * 100, n + fn * Math.cos(p) * 100, h + Math.sin(p) * 100, aim);
      return true;
    },
    hud: () =>
      `pilot   e ${e.toFixed(0)} n ${n.toFixed(0)} h ${h.toFixed(0)} m  hdg ${(((hdg % 360) + 360) % 360).toFixed(0)}°  pitch ${pitch.toFixed(0)}°  ${speed.toFixed(0)} m/s ${copied}\n        ${HELP}`,
  };
}
