// On-screen flight controls for touch (`pointer: coarse`) and the helicopter tap target; stands in for keys and mouse.

/** The tappable helicopter in viewport CSS px, plus the pose a boarding swoop lands on (plan metres, compass degrees). */
export interface HeliHit {
  x: number;
  y: number;
  r: number;
  e: number;
  n: number;
  h: number;
  hdg: number;
}

/** Pointer offset from a stick's centre to a move vector in the unit circle (y up); nothing inside the dead zone. */
export function stickVector(dx: number, dy: number, radius: number, dead = 0.2): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  const mag = Math.min(1, len / radius);
  if (mag <= dead || len === 0) return { x: 0, y: 0 };
  const s = (mag - dead) / (1 - dead);
  return { x: (dx / len) * s, y: (-dy / len) * s };
}

// The craft drifts ~100 px/s, so a mouse needs more than a speck-wide target too.
export const TOUCH_HIT_R = 48;
export const MOUSE_HIT_R = 24;

/** A tap or click lands on the helicopter: its drawn radius with slack, at least 48px on touch, so a finger on a distant speck still boards. */
export function heliHit(h: Pick<HeliHit, "x" | "y" | "r">, px: number, py: number, coarse: boolean): boolean {
  return Math.hypot(px - h.x, py - h.y) <= Math.max(h.r * 1.15, coarse ? TOUCH_HIT_R : MOUSE_HIT_R);
}

/** Speed multipliers the touch button cycles; 1x is the wheel's starting speed. */
export const SPEED_STEPS = [1, 2, 4] as const;
export const nextSpeedStep = (cur: number): number => SPEED_STEPS[(SPEED_STEPS.indexOf(cur as 1) + 1) % SPEED_STEPS.length]!;

export interface TouchAxes {
  fwd: number;
  strafe: number;
  climb: number;
  boost: boolean;
}

export interface TouchPad {
  axes: TouchAxes;
  focusLand(): void;
  /** Re-reads the building-names state (a key press may have changed it). */
  syncNames(): void;
  destroy(): void;
}

const BASE = "position:absolute;margin:0;padding:0;box-sizing:border-box;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;";
const GLASS = "color:#fff;background:rgba(20,20,24,.55);border:1.5px solid rgba(255,255,255,.55);backdrop-filter:blur(6px);";
const STICK = 140;
const THUMB = 58;

/** Mounts the sticks and buttons; `look` receives drag deltas in px from the right half, `land` the Land button. */
export function mountTouchPad(look: (dx: number, dy: number) => void, land: () => void, speed: (mult: number) => void, view: () => boolean = () => false, chase0 = false, names?: { get(): boolean; toggle(): void }): TouchPad {
  const axes: TouchAxes = { fwd: 0, strafe: 0, climb: 0, boost: false };
  const root = document.createElement("div");
  root.className = "pilot-touch";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Flight controls");
  root.style.cssText = `${BASE}position:fixed;inset:0;z-index:60;`;
  const inset = (side: string) => `calc(20px + env(safe-area-inset-${side}))`;

  const btn = (label: string, text: string, css: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.textContent = text;
    b.style.cssText = `${BASE}${GLASS}font:600 13px/1 system-ui,sans-serif;border-radius:50%;width:60px;height:60px;cursor:pointer;${css}`;
    root.append(b);
    return b;
  };
  // Hold buttons: pointer capture keeps the press alive when a thumb slides off.
  const hold = (b: HTMLButtonElement, on: () => void, off: () => void) => {
    const ids = new Set<number>();
    b.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { b.setPointerCapture(ev.pointerId); } catch { /* synthetic pointer */ }
      ids.add(ev.pointerId);
      on();
    });
    const up = (ev: PointerEvent) => {
      if (ids.delete(ev.pointerId) && !ids.size) off();
    };
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
  };
  const right = inset("right");
  const up = btn("Up", "Up", `right:${right};bottom:calc(168px + env(safe-area-inset-bottom));`);
  const down = btn("Down", "Down", `right:${right};bottom:calc(98px + env(safe-area-inset-bottom));`);
  const boost = btn("Boost, hold to go faster", "Boost", `right:${right};bottom:${inset("bottom")};`);
  let upOn = 0, downOn = 0;
  const climb = () => (axes.climb = upOn - downOn);
  hold(up, () => (upOn = 1, climb()), () => (upOn = 0, climb()));
  hold(down, () => (downOn = 1, climb()), () => (downOn = 0, climb()));
  let mult: number = SPEED_STEPS[0];
  const spd = btn("Speed, 1×", "1×", `right:calc(${right} + 70px);bottom:${inset("bottom")};width:52px;height:52px;`);
  spd.addEventListener("click", () => {
    mult = nextSpeedStep(mult);
    spd.textContent = `${mult}×`;
    spd.setAttribute("aria-label", `Speed, ${mult}×`);
    speed(mult);
  });
  hold(boost, () => (axes.boost = true), () => (axes.boost = false));
  // Labelled with the view a tap switches to.
  const cam = btn("Switch between cockpit and chase view", chase0 ? "1st" : "3rd", `right:calc(${right} + 130px);bottom:${inset("bottom")};width:52px;height:52px;`);
  cam.addEventListener("click", () => (cam.textContent = view() ? "1st" : "3rd"));

  const landBtn = document.createElement("button");
  landBtn.type = "button";
  landBtn.className = "pilot-land";
  landBtn.setAttribute("aria-label", "Land and hand control back");
  landBtn.textContent = "Land";
  landBtn.style.cssText = `${BASE}${GLASS}font:600 15px/1 system-ui,sans-serif;border-radius:22px;min-width:96px;height:44px;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));cursor:pointer;`;
  landBtn.addEventListener("click", land);
  root.append(landBtn);

  const namesBtn = document.createElement("button");
  namesBtn.type = "button";
  namesBtn.className = "pilot-names";
  namesBtn.textContent = "Names";
  namesBtn.setAttribute("aria-label", "Building names");
  namesBtn.style.cssText = `${BASE}${GLASS}font:600 13px/1 system-ui,sans-serif;border-radius:22px;min-width:84px;height:44px;left:${inset("left")};bottom:calc(174px + env(safe-area-inset-bottom));cursor:pointer;`;
  const syncNames = () => {
    const on = !!names?.get();
    namesBtn.setAttribute("aria-pressed", String(on));
    namesBtn.style.background = on ? "rgba(255,255,255,.9)" : "rgba(20,20,24,.55)";
    namesBtn.style.color = on ? "#111" : "#fff";
  };
  namesBtn.addEventListener("click", () => {
    names?.toggle();
    syncNames();
  });
  syncNames();
  if (names) root.append(namesBtn);

  const base = document.createElement("div");
  base.setAttribute("role", "group");
  base.setAttribute("aria-label", "Move stick: drag to move");
  base.tabIndex = 0;
  base.style.cssText = `${BASE}${GLASS}left:${inset("left")};bottom:${inset("bottom")};width:${STICK}px;height:${STICK}px;border-radius:50%;`;
  const thumb = document.createElement("div");
  thumb.style.cssText = `${BASE}width:${THUMB}px;height:${THUMB}px;border-radius:50%;background:rgba(255,255,255,.7);left:${(STICK - THUMB) / 2 - 1.5}px;top:${(STICK - THUMB) / 2 - 1.5}px;pointer-events:none;`;
  base.append(thumb);
  root.append(base);

  let stickId = -1;
  const drive = (ev: PointerEvent) => {
    const r = base.getBoundingClientRect();
    const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    const v = stickVector(dx, dy, STICK / 2);
    axes.strafe = v.x;
    axes.fwd = v.y;
    // The thumb follows the finger, clamped to the rim.
    const len = Math.hypot(dx, dy) || 1, k = Math.min(1, (STICK / 2 - THUMB / 4) / len);
    thumb.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  };
  const rest = () => {
    stickId = -1;
    axes.fwd = axes.strafe = 0;
    thumb.style.transform = "";
  };
  base.addEventListener("pointerdown", (ev) => {
    if (stickId >= 0) return;
    ev.preventDefault();
    stickId = ev.pointerId;
    try { base.setPointerCapture(ev.pointerId); } catch { /* synthetic pointer */ }
    drive(ev);
  });
  base.addEventListener("pointermove", (ev) => ev.pointerId === stickId && drive(ev));
  const end = (ev: PointerEvent) => ev.pointerId === stickId && rest();
  base.addEventListener("pointerup", end);
  base.addEventListener("pointercancel", end);

  // Anywhere else on the right half looks; the left half is the stick's, so a stray drag there does nothing.
  let lookId = -1, lx = 0, ly = 0;
  root.addEventListener("pointerdown", (ev) => {
    if (ev.target !== root || lookId >= 0 || ev.clientX < innerWidth / 2) return;
    ev.preventDefault();
    lookId = ev.pointerId;
    [lx, ly] = [ev.clientX, ev.clientY];
    try { root.setPointerCapture(ev.pointerId); } catch { /* synthetic pointer */ }
  });
  root.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== lookId) return;
    look((ev.clientX - lx) * 1.6, (ev.clientY - ly) * 1.6);
    [lx, ly] = [ev.clientX, ev.clientY];
  });
  const lookEnd = (ev: PointerEvent) => ev.pointerId === lookId && (lookId = -1);
  root.addEventListener("pointerup", lookEnd);
  root.addEventListener("pointercancel", lookEnd);
  root.addEventListener("contextmenu", (ev) => ev.preventDefault());

  document.body.append(root);
  return { axes, focusLand: () => landBtn.focus({ preventScroll: true }), syncNames, destroy: () => root.remove() };
}
