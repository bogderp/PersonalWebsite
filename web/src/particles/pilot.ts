// `?pilot`: the owner flies the fly-by camera by hand and copies a `?cam=` link that reproduces the shot headless.
import type { V3 } from "./flight";
import { localDeltaM, localToPlan, planToLocal, type Metres } from "./frame";
import { DEG, approach } from "./math";
import { readNames, writeNames } from "./pilot-names";
import { heliHit, mountTouchPad, type HeliHit, type TouchPad } from "./pilot-touch";

export interface Pilot {
  /** Writes eye and aim (local units); false until the formation's scale is known. */
  pose(dt: number, m: Metres | undefined, eye: V3, aim: V3): boolean;
  /** Bank angle in degrees, positive leaning right; 0 when idle so the horizon stays level. */
  roll(): number;
  hud(): string;
  /** True while the camera is hand-flown or easing back to the route; the lens shift stays off. */
  engaged(): boolean;
  /** Typed `fly` before any input: the route keeps flying; call after the route's final eye and aim are set. */
  follow(dt: number, m: Metres | undefined, eye: V3, aim: V3): void;
  /** True for `?pilot` or the Studio's Pilot control (dev HUD, copy link); false for the type-`fly` egg. */
  readonly dev: boolean;
  /** The Studio's Pilot control: a dev session from the route's current pose. */
  take(): void;
  /** Eases back to the route, as Esc does for the egg. */
  handBack(): void;
  /** The mouse is over the helicopter: the scene slows so a click can land. */
  hovering(): boolean;
  /** Between a tap on the helicopter and arriving in its seat. */
  boarding(): boolean;
  /** Aboard and still on the craft's lap: the first stick, key or look input takes over. */
  riding(): boolean;
  /** The session began by boarding the helicopter; typed `fly` leaves it flying its lap. */
  aboard(): boolean;
  /** The craft's pose (plan metres) and fade-in while the chase view shows it; null in the cockpit. */
  chase(): { e: number; n: number; h: number; hdg: number; bank: number; tilt: number; vis: number } | null;
  /** What other visitors see: the craft once seated and hand-flown; null while boarding, off, or in `?pilot`. */
  craft(): { e: number; n: number; h: number; hdg: number; bank: number; tilt: number } | null;
  /** Mid-air crash: the screen fades black, the craft respawns at `edge` and the autopilot flies it in. False if not flying. */
  crash(edge: SkyEdge): boolean;
  /** 0..1 scatter of the craft while it crashes. */
  boom(): number;
  /** The fly-by left the screen: drop an egg session without a blend. */
  park(): void;
  /** Hand-flying with the visitor's "Building names" switch on: every landmark carries its name. */
  names(): boolean;
}

import { approachS, BOARD_S, CHASE_BACK, CHASE_UP, chaseAt, ORBIT_S, orbitDeg, swoopAt, TURN_AT } from "./swoop";
import { tiltFor } from "./heli-path";
import { enterAlong, pushBack } from "./sky-bounds";
import { CRASH, createCrash, createOverlay, respawnPose, type Crash, type CrashOverlay } from "./crash";
import type { SkyEdge } from "./sky-protocol";
const HELP = "WASD move  Space up  Ctrl down  Shift boost  mouse steer  Esc release  arrows look  wheel speed  3/1 chase/cockpit  C copy link  H hide copy  N building names";
const MOVE = new Set(["w", "a", "s", "d", " ", "Control"]);
// Only these take the craft off a typed-fly ride; view and utility keys leave it touring.
const FLIGHT = new Set([...MOVE, "Shift", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
const EGG_KEYS = "click    steer with the mouse\nWASD     move\nSpace    up\nCtrl     down\nShift    boost\narrows   look\nwheel    speed\n3 / 1    chase / cockpit\nEsc      free the mouse\nEsc ×2   hand it back\nN        building names";
const EGG_HEAD_MS = 4500;
const SPEED0 = 40;
const BOOST = 2.5;

/** Dormant until `?pilot` or typing `fly` on the fly-by; `?cam=e,n,h,heading,pitch` (plan metres, degrees) sets the `?pilot` start pose. */
export function createPilot(signal: AbortSignal, active: () => boolean, heli: () => HeliHit | null = () => null, livePose: () => { e: number; n: number; h: number; hdg: number; bank: number; tilt: number } | null = () => null): Pilot {
  const q = new URLSearchParams(location.search);
  let dev = q.has("pilot");
  type Mode = "off" | "on" | "out";
  let mode: Mode = dev ? "on" : "off";
  // The egg starts from the route's current pose, captured at the first pose() call.
  let seed = false;
  let namesOn = readNames();
  const toggleNames = () => {
    namesOn = !namesOn;
    writeNames(namesOn);
    pad?.syncNames();
  };
  let back = 0;
  const from: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  let note: HTMLElement | null = null;
  const fine = () => matchMedia("(pointer: fine)").matches;
  let typed = "";
  let pad: TouchPad | null = null;
  // Boarding: ease from the route's pose to the helicopter's seat.
  let board: HeliHit | null = null;
  let swoop: { t: number; dur: number; door: number; chase: boolean; from: number[]; to: number[] } | null = null;
  let ride = false;
  let rideV = 0;
  // Typed `fly` rides the tour untouched until the first input; vE/vN/vH is the route's velocity (m/s) for the handover.
  let auto = false;
  let tracked = false;
  let [vE, vN, vH] = [0, 0, 0];
  // Chase view: the camera sits behind and above the craft, which is drawn at the player's pose.
  let third = false;
  let tp = 0;
  let onHeli = false;
  // 0..1 through the orbit from the craft's side to its tail; 1 outside a chase arrival.
  let orbT = 1;
  // Default: across Michigan Avenue from the Art Institute's steps, looking east.
  const c = (q.get("cam") ?? "").split(",").map(Number);
  let [e, n, h, hdg, pitch] = (c.length === 5 && c.every(Number.isFinite) ? c : [120, -271, 70, 90, -14]) as [number, number, number, number, number];
  let speed = SPEED0;
  const edge: [number, number, number] = [0, 0, 0];
  let copied = "";
  const keys = new Set<string>();
  let drag: [number, number] | null = null;
  let noLock = !document.documentElement.requestPointerLock;
  let hdgT = hdg;
  let lockAt = 0;
  let vF = 0, vS = 0, vR = 0, bank = 0, tilt = 0, dip = 0;
  const locked = () => !!document.pointerLockElement;
  const norm = (ev: KeyboardEvent) => (ev.key.length === 1 ? ev.key.toLowerCase() : ev.key);
  // Hands the craft over at its lap speed, so taking control never stalls it.
  const takeOver = () => {
    if (!ride) return;
    ride = false;
    hdgT = hdg;
    vF = rideV;
  };
  const grab = () => {
    if (!auto) return;
    auto = false;
    hdgT = hdg;
    const a = hdg * DEG;
    const [fe, fn] = [Math.sin(a), Math.cos(a)];
    // The intro dive (pulled back 5x on tablets) can sit km outside the box; pushBack's per-axis clamp would then swing the city out of frame.
    const p = pitch * DEG;
    [e, n, h] = enterAlong(e, n, h, [fe * Math.cos(p), fn * Math.cos(p), Math.sin(p)]);
    h = Math.max(2, h);
    // Capped at boost: mid-dive, times the tight-strip pull-back, the route moves km/s and would fling the craft off the city.
    const cap = Math.min(1, (speed * BOOST) / (Math.hypot(vE, vN, vH) || 1));
    vF = (vE * fe + vN * fn) * cap;
    vS = (vE * fn - vN * fe) * cap;
    vR = vH * cap;
  };
  let cx: Crash | null = null;
  let veil: CrashOverlay | null = null;
  const endCrash = () => {
    veil?.release();
    veil = cx = null;
  };
  const turn = (dx: number, dy: number) => {
    if (cx) return;
    grab();
    takeOver();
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
      if (mode === "off") {
        if (ev.ctrlKey || ev.altKey || !fine()) return;
        typed = (typed + k).slice(-3);
        if (typed === "fly") engage();
        return;
      }
      if (mode === "out") return;
      if (k === "Escape" && !dev && !locked() && performance.now() - lockAt > 150) {
        release();
        return;
      }
      // Ctrl is a flight key, so it only passes browser shortcuts for non-flight keys.
      if (ev.ctrlKey && !MOVE.has(k)) return;
      if (FLIGHT.has(k)) grab();
      if (k === "3") auto || chaseView();
      else if (k === "1") auto || (third = false);
      else if (k === "n") toggleNames();
      else if (k === "c") void copy();
      else if (k === "h") {
        const main = document.querySelector<HTMLElement>("main");
        if (main) main.style.visibility = main.style.visibility ? "" : "hidden";
      }
      else if (!auto) keys.add(k);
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
      if (mode !== "on" || !active() || typing(ev.target)) return;
      grab();
      speed = Math.min(400, Math.max(5, speed * (ev.deltaY > 0 ? 0.9 : 1.1)));
      ev.preventDefault();
      ev.stopImmediatePropagation();
    },
    { ...opts, passive: false },
  );
  addEventListener("pointerdown", (ev) => {
    if (mode !== "on" || !active() || ev.button !== 0 || locked() || ev.pointerType === "touch" || (ev.target as Element).closest?.("a, button, input, textarea, select, label, .studio")) return;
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
    if (mode === "on" && active() && locked()) turn(ev.movementX, ev.movementY);
  }, opts);
  addEventListener("pointermove", (ev) => {
    if (!drag || locked() || ev.pointerType === "touch") return;
    turn((ev.clientX - drag[0]) * 1.25, (ev.clientY - drag[1]) * 1.25);
    drag = [ev.clientX, ev.clientY];
  }, opts);
  addEventListener("pointerup", () => (drag = null), opts);
  // A tap or click that lands on the helicopter boards it; a drag or a press on a link or button does not.
  let down: [number, number, number, HeliHit] | null = null;
  const solid = (t: EventTarget | null, coarse = false) => {
    const el = t as Element | null;
    // A finger gets the helicopter over page links and buttons, but never over the cheat controls.
    return !!el?.closest?.(coarse ? ".cheat-btn, .cheat-panel" : "a, button, input, textarea, select, label");
  };
  const hit = (x: number, y: number, coarse: boolean) => {
    const h = mode === "off" ? heli() : null;
    return h && heliHit(h, x, y, coarse) ? h : null;
  };
  addEventListener("pointerdown", (ev) => {
    const coarse = ev.pointerType !== "mouse";
    // Tested here, not on release: the craft moves during a tap.
    const h = ev.button === 0 && !solid(ev.target, coarse) ? hit(ev.clientX, ev.clientY, coarse) : null;
    down = h ? [ev.clientX, ev.clientY, performance.now(), h] : null;
  }, opts);
  addEventListener("pointerup", (ev) => {
    const d = down;
    down = null;
    if (!d || Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) > 10 || performance.now() - d[2] > 600) return;
    if (mode === "off") boardHeli(d[3]);
  }, opts);
  let hover = false;
  // Re-tested every frame as well: the camera drifts, so the craft can sweep under a still cursor.
  let mouse: [number, number, boolean] | null = null;
  const setHover = () => {
    const on = !!mouse && !mouse[2] && !!hit(mouse[0], mouse[1], false);
    if (on === hover) return;
    hover = on;
    document.documentElement.toggleAttribute("data-heli-hover", on);
  };
  addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse") return;
    mouse = [ev.clientX, ev.clientY, solid(ev.target)];
    setHover();
  }, { signal, passive: true });
  document.addEventListener("pointerlockerror", () => (noLock = true), { signal });
  document.addEventListener("pointerlockchange", () => {
    keys.clear();
    lockAt = performance.now();
  }, { signal });

  let settle = 0;
  let seeWatch: IntersectionObserver | null = null;
  function say(on: boolean) {
    clearTimeout(settle);
    seeWatch?.disconnect();
    seeWatch = null;
    note?.remove();
    note = null;
    if (!on) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A static wrapper so one remove() drops both fixed children.
    const el = (note = document.createElement("div"));
    const head = document.createElement("p");
    const touch = !!pad;
    head.textContent = touch ? "You're flying — left stick moves, drag to look" : "Easter egg found — you can fly now";
    const keys = document.createElement("p");
    keys.textContent = EGG_KEYS;
    keys.className = "pilot-keys";
    el.append(head);
    if (!touch) el.append(keys);
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    const fade = calm ? "none" : "opacity .7s ease, bottom .4s ease";
    const pill = `position:fixed;margin:0;z-index:50;pointer-events:none;color:#fff;background:rgba(20,20,24,.72);backdrop-filter:blur(6px);opacity:${calm ? 1 : 0};transition:${fade}`;
    head.style.cssText = `${pill};left:50%;${touch ? "top:calc(132px + env(safe-area-inset-top))" : "bottom:1.5rem"};transform:translateX(-50%);font:inherit;font-size:15px;font-weight:600;letter-spacing:.01em;padding:.5em 1.1em;border-radius:1.2em;text-align:center;white-space:nowrap`;
    // Bottom right like ?debug; monospace aligns the keys.
    keys.style.cssText = `${pill};right:8px;bottom:8px;font:11px/1.45 ui-monospace,monospace;padding:8px 10px;border-radius:6px;white-space:pre`;
    document.body.append(el);
    // Lifted clear of the "See the view" link only while it's on screen.
    const see = touch ? null : document.querySelector("a.see");
    if (see) {
      seeWatch = new IntersectionObserver(([en]) => (keys.style.bottom = en?.isIntersecting ? "96px" : "8px"));
      seeWatch.observe(see);
    }
    if (!calm) requestAnimationFrame(() => requestAnimationFrame(() => (head.style.opacity = keys.style.opacity = "1")));
    settle = window.setTimeout(() => (head.style.opacity = "0"), EGG_HEAD_MS);
  }
  function engage(from?: HeliHit) {
    typed = "";
    mode = "on";
    document.dispatchEvent(new CustomEvent("story:egg", { detail: { id: "pilot" } }));
    seed = true;
    keys.clear();
    board = from ?? null;
    swoop = null;
    ride = false;
    auto = !from && !dev;
    tracked = false;
    [vE, vN, vH] = [0, 0, 0];
    // Boarding lands in the chase view (it pulls out once seated); typed `fly` starts in the cockpit.
    onHeli = third = !!from;
    tp = 0;
    orbT = 1;
    // Taps and typed `fly` alike get the sticks on a touch-first device.
    if (matchMedia("(pointer: coarse)").matches) {
      pad = mountTouchPad(turn, release, (mult) => (speed = SPEED0 * mult), () => (third ? (third = false) : chaseView()), third, { get: () => namesOn, toggle: toggleNames });
      document.documentElement.dataset.piloting = "touch";
      pad.focusLand();
    }
    flying(true);
    hover = false;
    document.documentElement.removeAttribute("data-heli-hover");
    say(true);
  }
  // From a typed `fly` session the chase view first flies over to the helicopter and rides its lap.
  function chaseView(): boolean {
    third = true;
    const live = onHeli ? null : livePose();
    if (!live) return true;
    onHeli = true;
    ride = false;
    vF = vS = vR = 0;
    startSwoop(live);
    return true;
  }
  // The chase view comes in on the side it faces, then arcs to the craft's tail; the cockpit steps in from the door.
  function startSwoop(c: { e: number; n: number; h: number; hdg: number }) {
    const far = approachS(Math.hypot(c.e - e, c.n - n, c.h - h));
    const dur = third ? far / TURN_AT : far + BOARD_S;
    swoop = { t: 0, dur, door: far / dur, chase: third, from: [e, n, h, hdg, pitch], to: [c.e, c.n, c.h + 4, c.hdg, -6] };
  }
  function boardHeli(h: HeliHit) {
    engage(h);
  }
  // Page copy fades out (CSS, keyed on data-flying) and leaves the accessibility tree while the pilot has the view.
  function flying(on: boolean) {
    document.documentElement.toggleAttribute("data-flying", on);
    for (const el of document.querySelectorAll<HTMLElement>("main .beat-copy, main .view-only")) el.inert = on;
  }
  function unpad() {
    pad?.destroy();
    pad = null;
    delete document.documentElement.dataset.piloting;
  }
  function release() {
    mode = auto ? "off" : "out";
    auto = false;
    endCrash();
    back = 1;
    keys.clear();
    drag = null;
    swoop = null;
    ride = false;
    unpad();
    flying(false);
    say(false);
  }
  signal.addEventListener("abort", () => (endCrash(), unpad(), flying(false), say(false)));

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
      if (mouse) setHover();
      if (mode === "off" || !m) return false;
      dt = Math.min(dt, 0.1);
      if (auto && (pad?.axes.fwd || pad?.axes.strafe || pad?.axes.climb || pad?.axes.boost)) grab();
      if (auto) return false;
      if (seed) {
        seed = false;
        [e, n, h] = localToPlan(m, eye, [0, 0, 0]);
        h = Math.max(2, h);
        const [de, dn, dh] = localDeltaM(m, eye, aim, [0, 0, 0]);
        hdg = hdgT = (Math.atan2(de, dn) * 180) / Math.PI;
        pitch = Math.max(-85, Math.min(60, (Math.atan2(dh, Math.hypot(de, dn)) * 180) / Math.PI));
        vF = vS = vR = bank = dip = 0;
        if (board) {
          startSwoop(board);
          board = null;
        }
      }
      if (swoop) {
        // The craft keeps flying its lap during the approach, so the target is live.
        const live = livePose();
        if (live) swoop.to = [live.e, live.n, live.h + 4, live.hdg, -6];
        swoop.t += dt / swoop.dur;
        const k = Math.min(1, swoop.t);
        [e, n, h, hdg, pitch] = (swoop.chase ? chaseAt(k, swoop.from, swoop.to) : swoopAt(k, swoop.from, swoop.to, swoop.door)) as [number, number, number, number, number];
        if (k >= 1) {
          // Seat the state on the craft; the camera is already at its tail.
          if (swoop.chase) {
            [e, n, h, hdg, pitch] = swoop.to as [number, number, number, number, number];
            tp = 1;
            orbT = 1;
          }
          swoop = null;
          ride = true;
        }
        hdgT = hdg;
      }
      if (mode === "out") {
        back = approach(back, 0, 1 / 0.35, dt);
        bank = approach(bank, 0, 1 / 0.15, dt);
        if (back < 0.01) {
          mode = "off";
          return false;
        }
        for (let i = 0; i < 3; i++) {
          eye[i] = eye[i]! + (from[0][i]! - eye[i]!) * back;
          aim[i] = aim[i]! + (from[1][i]! - aim[i]!) * back;
        }
        return true;
      }
      if (cx) {
        cx.step(dt * 1000);
        veil?.set(cx.cover, cx.down() ? "down" : "auto");
        if (cx.done()) endCrash();
      }
      const ax = cx ? undefined : pad?.axes;
      if (ride && (keys.size || ax?.fwd || ax?.strafe || ax?.climb || ax?.boost)) takeOver();
      const live = ride ? livePose() : null;
      if (live) {
        rideV = dt > 0 ? Math.hypot(live.e - e, live.n - n) / dt : rideV;
        [e, n, h, hdg] = [live.e, live.n, live.h + 4, live.hdg];
        hdgT = hdg;
        bank = live.bank;
        tilt = live.tilt;
        vF = vS = vR = dip = 0;
      }
      const frozen = !!cx?.down();
      const k = (a: string, b?: string) => cx ? 0 : (keys.has(a) || (b ? keys.has(b) : false) ? 1 : 0);
      if (!live) {
        hdgT += (k("ArrowRight") - k("ArrowLeft")) * 60 * dt;
        pitch = Math.max(-85, Math.min(60, pitch + (k("ArrowUp") - k("ArrowDown")) * 40 * dt));
        const top = speed * (keys.has("Shift") || pad?.axes.boost ? BOOST : 1);
        const lim = (v: number) => Math.max(-1, Math.min(1, v));
        const tF = cx?.auto() ? CRASH.autoV : lim(k("w") - k("s") + (ax?.fwd ?? 0)) * top;
        const tS = lim(k("d") - k("a") + (ax?.strafe ?? 0)) * top;
        const tR = lim(k(" ") - k("Control") + (ax?.climb ?? 0)) * top;
        // Slower to stop than to start, like rotor inertia.
        const tau = (to: number, v: number) => (Math.abs(to) < Math.abs(v) ? 0.27 : 0.2);
        vF = approach(vF, tF, 1 / tau(tF, vF), dt);
        vS = approach(vS, tS, 1 / tau(tS, vS), dt);
        vR = approach(vR, tR, 1 / tau(tR, vR), dt);
        const prev = hdg;
        hdg = approach(hdg, hdgT, 1 / 0.08, dt);
        const yawRate = dt > 0 ? (hdg - prev) / dt : 0;
        const accel = Math.max(-1, Math.min(1, (tF - vF) / speed));
        // The rotor leans the way it pushes: more speed, more lean, plus a kick while speeding up or braking.
        const bankTo = Math.max(-35, Math.min(35, tiltFor(vS) + Math.max(-1, Math.min(1, yawRate / 120)) * 12));
        bank = approach(bank, bankTo, 1 / 0.15, dt);
        tilt = approach(tilt, Math.max(-35, Math.min(35, tiltFor(vF) + 8 * accel)), 1 / 0.15, dt);
        dip = approach(dip, -5 * accel, 1 / 0.15, dt);
        const a = hdg * DEG;
        const [fe, fn] = [Math.sin(a), Math.cos(a)];
        const mv = frozen ? 0 : dt;
        e += (fe * vF + fn * vS) * mv;
        n += (fn * vF - fe * vS) * mv;
        h += vR * mv;
        if (h < 2) {
          h = 2;
          vR = Math.max(0, vR);
        }
        if (!dev) [e, n, h] = pushBack(e, n, h, dt, edge);
      }
      const a = hdg * DEG;
      const [fe, fn] = [Math.sin(a), Math.cos(a)];
      tp = approach(tp, third && !swoop ? 1 : 0, 1 / 0.25, dt);
      const p = (pitch + dip) * DEG;
      orbT = Math.min(1, orbT + dt / ORBIT_S);
      const ob = a + orbitDeg(orbT) * DEG, ahead = 100 * (orbitDeg(orbT) - 90) / 90;
      const [ce, cn, ch] = [e + Math.sin(ob) * CHASE_BACK * tp, n + Math.cos(ob) * CHASE_BACK * tp, h + CHASE_UP * tp];
      planToLocal(m, ce, cn, ch, eye);
      // Aim ahead of the craft (not the eye), in metres despite the vertical stretch; mid-orbit the aim is the craft.
      planToLocal(m, e + fe * Math.cos(p) * ahead, n + fn * Math.cos(p) * ahead, h + Math.sin(p) * ahead, aim);
      from[0] = [eye[0]!, eye[1]!, eye[2]!];
      from[1] = [aim[0]!, aim[1]!, aim[2]!];
      return true;
    },
    // The chase camera keeps the horizon level; only the craft banks.
    roll: () => (mode === "off" ? 0 : bank * (1 - tp)),
    chase: () => (mode === "on" && tp > 0.01 ? { e, n, h: h - 4, hdg, bank, tilt, vis: tp } : null),
    craft: () => (mode === "on" && !auto && !swoop && !board && !dev && !cx?.down() ? { e, n, h: h - 4, hdg, bank, tilt } : null),
    crash(edge) {
      if (mode !== "on" || auto || dev || swoop || board || cx) return false;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      ride = false;
      keys.clear();
      vF = vS = vR = 0;
      veil = createOverlay(calm);
      cx = createCrash(calm, () => {
        const s = respawnPose(edge);
        [e, n, h, hdg, pitch] = [s.e, s.n, s.h, s.hdg, -4];
        hdgT = hdg;
        vF = CRASH.autoV;
        bank = tilt = dip = 0;
      });
      return true;
    },
    boom: () => cx?.boom ?? 0,
    engaged: () => mode !== "off" && !auto,
    follow(dt, m, eye, aim) {
      if (!auto || mode !== "on" || !m || dt <= 0) return;
      dt = Math.min(dt, 0.1);
      const [pe, pn, ph] = [e, n, h];
      [e, n, h] = localToPlan(m, eye, [0, 0, 0]);
      const [de, dn, dh] = localDeltaM(m, eye, aim, [0, 0, 0]);
      hdg = hdgT = (Math.atan2(de, dn) * 180) / Math.PI;
      pitch = Math.max(-85, Math.min(60, (Math.atan2(dh, Math.hypot(de, dn)) * 180) / Math.PI));
      vF = vS = vR = bank = tilt = dip = 0;
      seed = false;
      if (tracked) {
        const k = Math.min(1, dt / 0.1);
        vE += ((e - pe) / dt - vE) * k;
        vN += ((n - pn) / dt - vN) * k;
        vH += ((h - ph) / dt - vH) * k;
      }
      tracked = true;
    },
    get dev() {
      return dev;
    },
    take() {
      if (mode === "on") return;
      auto = false;
      [dev, mode, seed, board, swoop, ride, onHeli, third, tp, orbT] = [true, "on", true, null, null, false, false, false, 0, 1];
      keys.clear();
    },
    handBack() {
      if (mode !== "on") return;
      release();
      dev = false;
    },
    names: () => mode === "on" && namesOn,
    park() {
      if (dev || mode === "off") return;
      mode = "off";
      auto = false;
      endCrash();
      keys.clear();
      swoop = null;
      ride = false;
      unpad();
      flying(false);
      say(false);
    },
    boarding: () => !!board || !!swoop,
    riding: () => ride,
    aboard: () => mode !== "off" && onHeli,
    hovering: () => hover,
    hud: () =>
      `pilot   e ${e.toFixed(0)} n ${n.toFixed(0)} h ${h.toFixed(0)} m  hdg ${(((hdg % 360) + 360) % 360).toFixed(0)}°  pitch ${pitch.toFixed(0)}°  ${speed.toFixed(0)} m/s ${copied}\n        ${locked() ? "" : noLock ? "drag to look  " : "click to fly  "}${HELP}`,
  };
}
