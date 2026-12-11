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
  /** Bank angle in degrees, positive leaning right; 0 when idle so the horizon stays level. */
  roll(): number;
  hud(): string;
}

const HELP = "WASD move  Space up  Ctrl down  Shift boost  mouse steer  Esc release  arrows look  wheel speed  C copy link  H hide copy";
const MOVE = new Set(["w", "a", "s", "d", " ", "Control"]);
const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
// One-pole ease: a time constant of ~1/3 of the settle time reaches 95%.
const ease = (cur: number, to: number, tau: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-dt / tau));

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
  let noLock = !document.documentElement.requestPointerLock;
  let hdgT = hdg;
  let vF = 0, vS = 0, vR = 0, bank = 0, dip = 0;
  const locked = () => !!document.pointerLockElement;
  const norm = (ev: KeyboardEvent) => (ev.key.length === 1 ? ev.key.toLowerCase() : ev.key);
  const turn = (dx: number, dy: number) => {
    hdgT += dx * 0.12;
    pitch = Math.max(-85, Math.min(60, pitch - dy * 0.12));
  };

  const opts = { capture: true, signal };
  // Capture phase, so the pager and smooth scroll never see the pilot's keys and wheel.
  addEventListener(
    "keydown",
    (ev) => {
      if (!active() || typing(ev.target) || ev.metaKey) return;
      const k = norm(ev);
      // Ctrl is a flight key, so it only passes browser shortcuts for non-flight keys.
      if (ev.ctrlKey && !MOVE.has(k)) return;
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
  addEventListener("keyup", (ev) => keys.delete(norm(ev)), opts);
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
    if (!active() || ev.button !== 0 || locked() || (ev.target as Element).closest?.("a, button, input, textarea, select, label")) return;
    if (noLock) drag = [ev.clientX, ev.clientY];
    else {
      try {
        // Older browsers return undefined, newer a promise that can reject.
        Promise.resolve(document.documentElement.requestPointerLock()).catch(() => (noLock = true));
      } catch {
        noLock = true;
      }
    }
  }, opts);
  addEventListener("mousemove", (ev) => {
    if (active() && locked()) turn(ev.movementX, ev.movementY);
  }, opts);
  addEventListener("pointermove", (ev) => {
    if (!drag || locked()) return;
    turn((ev.clientX - drag[0]) * 1.25, (ev.clientY - drag[1]) * 1.25);
    drag = [ev.clientX, ev.clientY];
  }, opts);
  addEventListener("pointerup", () => (drag = null), opts);
  document.addEventListener("pointerlockerror", () => (noLock = true), { signal });
  document.addEventListener("pointerlockchange", () => keys.clear(), { signal });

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
      dt = Math.min(dt, 0.1);
      const k = (a: string, b?: string) => (keys.has(a) || (b ? keys.has(b) : false) ? 1 : 0);
      hdgT += (k("ArrowRight") - k("ArrowLeft")) * 60 * dt;
      pitch = Math.max(-85, Math.min(60, pitch + (k("ArrowUp") - k("ArrowDown")) * 40 * dt));
      const top = speed * (keys.has("Shift") ? 2.5 : 1);
      const tF = (k("w") - k("s")) * top;
      const tS = (k("d") - k("a")) * top;
      const tR = (k(" ") - k("Control")) * top;
      // Slower to stop than to start, like rotor inertia.
      const tau = (to: number, v: number) => (Math.abs(to) < Math.abs(v) ? 0.27 : 0.2);
      vF = ease(vF, tF, tau(tF, vF), dt);
      vS = ease(vS, tS, tau(tS, vS), dt);
      vR = ease(vR, tR, tau(tR, vR), dt);
      const prev = hdg;
      hdg = ease(hdg, hdgT, 0.08, dt);
      const yawRate = dt > 0 ? (hdg - prev) / dt : 0;
      const bankTo = Math.max(-1, Math.min(1, vS / speed + yawRate / 120)) * 12;
      bank = ease(bank, bankTo, 0.15, dt);
      const accel = Math.max(-1, Math.min(1, (tF - vF) / speed));
      dip = ease(dip, -5 * accel, 0.15, dt);
      const a = (hdg * Math.PI) / 180;
      const [fe, fn] = [Math.sin(a), Math.cos(a)];
      e += (fe * vF + fn * vS) * dt;
      n += (fn * vF - fe * vS) * dt;
      h += vR * dt;
      if (h < 2) {
        h = 2;
        vR = Math.max(0, vR);
      }
      const p = ((pitch + dip) * Math.PI) / 180;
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
    roll: () => bank,
    hud: () =>
      `pilot   e ${e.toFixed(0)} n ${n.toFixed(0)} h ${h.toFixed(0)} m  hdg ${(((hdg % 360) + 360) % 360).toFixed(0)}°  pitch ${pitch.toFixed(0)}°  ${speed.toFixed(0)} m/s ${copied}\n        ${locked() ? "" : noLock ? "drag to look  " : "click to fly  "}${HELP}`,
  };
}
