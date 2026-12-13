// The fly-by's roof banner: a post grows from the toured landmark's roof centre and a name box opens about its top.
import type { Solid, Stop, V3 } from "./flight";

/** Seconds. A hold may shrink to `minHold` to fit a short view of the roof; shorter than that the stop goes unlabelled. */
export const BANNER = { grow: 0.35, open: 0.25, hold: 3, minHold: 1.5, close: 0.25, drop: 0.3, fade: 0.25, gap: 0.3 };
/** Shortest post (px) before the box gives up rather than sit on the roof. */
const MIN_POST = 12;
/** How far off-centre (share of box width) the box may slide at an edge; further would read as a flag. */
const MAX_SHIFT = 0.25;
/** Look-ahead sample spacing (s); bounds carry a few px of margin for the motion between samples. */
const STEP = 0.05;

export interface Phase {
  line: number;
  box: number;
  alpha: number;
}

const out3 = (u: number) => 1 - (1 - u) ** 3;
const inOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const runTime = (hold: number) => BANNER.grow + BANNER.open + hold + BANNER.close + BANNER.drop;

export function bannerPhase(age: number, hold = BANNER.hold, reduce = false): Phase | null {
  const { grow, open, close, drop, fade } = BANNER;
  const t1 = grow, t2 = t1 + open, t3 = t2 + hold, t4 = t3 + close, end = t4 + drop;
  if (age < 0 || age > end) return null;
  if (reduce) return { line: 1, box: 1, alpha: clamp01(Math.min(age, end - age) / fade) };
  const line = age < t1 ? out3(age / grow) : age <= t4 ? 1 : 1 - inOut((age - t4) / drop);
  const box = age < t1 || age > t4 ? 0 : age < t2 ? out3((age - t1) / open) : age <= t3 ? 1 : 1 - inOut((age - t3) / close);
  return { line, box, alpha: 1 };
}

/** The normal close and drop, started early from phase `from` when the roof leaves view unplanned (scroll, resize). */
export function collapsePhase(from: Phase, u: number): Phase | null {
  const close = from.box > 0 ? BANNER.close : 0;
  if (u < 0 || u > close + BANNER.drop) return null;
  const box = u < close ? from.box * (1 - inOut(u / close)) : 0;
  const line = u < close ? from.line : from.line * (1 - inOut((u - close) / BANNER.drop));
  return { line, box, alpha: from.alpha };
}

export interface Slot {
  start: number;
  hold: number;
}

/** Earliest start in [from, latest] whose whole run passes `fits`: the full hold if any run allows it, else the longest. */
export function fitSlot(from: number, latest: number, fits: (t: number) => boolean, step = STEP): Slot | null {
  const fixed = runTime(0);
  const n = Math.floor((latest + runTime(BANNER.hold) - from) / step);
  let best: Slot | null = null;
  let a = -1;
  for (let i = 0; i <= n + 1; i++) {
    const ok = i <= n && fits(from + i * step);
    if (ok && a < 0) a = i;
    if (ok || a < 0) continue;
    // Samples a..i-1 are good; the run must end on the last good one.
    const start = from + a * step, h = Math.min(BANNER.hold, (i - 1 - a) * step - fixed);
    a = -1;
    if (start > latest + 1e-9 || h < BANNER.minHold - 1e-9) continue;
    if (h >= BANNER.hold - 1e-9) return { start, hold: BANNER.hold };
    if (!best || h > best.hold) best = { start, hold: h };
  }
  return best;
}

export interface Booking {
  key: string;
  t0: number;
  slot: Slot | null;
}

export interface Current {
  key: string;
  age: number;
  hold: number;
}

/** Books the named stops starting within `horizon` of `now`, each after the last banner ends; null slot = skipped. */
export function book(prev: Booking[], stops: Stop[], named: (key: string) => boolean, fits: (key: string, t: number) => boolean, now: number, horizon = 20): Booking[] {
  const out = prev.filter((b, i) => i === prev.length - 1 || !b.slot || b.slot.start + runTime(b.slot.hold) > now - 1);
  const last = () => out.findLast((b) => b.slot)?.slot;
  const done = out.at(-1)?.t0 ?? -Infinity;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]!;
    if (s.t0 <= done || !named(s.key)) continue;
    if (s.t0 > now + horizon) break;
    const l = last();
    // From mid-transit, when the camera already aims at this stop.
    const from = Math.max(now + STEP, l ? l.start + runTime(l.hold) + BANNER.gap : -Infinity, ((i ? stops[i - 1]!.t1 : 0) + s.t0) / 2);
    out.push({ key: s.key, t0: s.t0, slot: from <= s.t1 ? fitSlot(from, s.t1, (t) => fits(s.key, t)) : null });
  }
  return out;
}

/** Drops bookings not yet started (the view changed), keeping a running banner. */
export function rebook(prev: Booking[], now: number): Booking[] {
  let k = -1;
  prev.forEach((b, i) => {
    if (b.slot && b.slot.start <= now) k = i;
  });
  return prev.slice(0, k + 1);
}

export function slotAt(bookings: Booking[], t: number): Current | null {
  for (const b of bookings) if (b.slot && t >= b.slot.start && t <= b.slot.start + runTime(b.slot.hold)) return { key: b.key, age: t - b.slot.start, hold: b.slot.hold };
  return null;
}

export const VARIANTS = ["a", "b", "c"] as const;
export type Variant = (typeof VARIANTS)[number];
export function bannerVariant(search: string): Variant {
  const v = new URLSearchParams(search).get("banner");
  return VARIANTS.find((x) => x === v) ?? "a";
}

/** Point to viewport px through the fly camera (view, lens shift, vertical fov); false behind the eye. */
export function projectView(v: ArrayLike<number>, lens: ArrayLike<number>, cw: number, ch: number, fov: number, p: V3, out: Float32Array): boolean {
  const [x, y, z] = p;
  const vz = v[2]! * x + v[6]! * y + v[10]! * z + v[14]!;
  if (vz > -0.05) return false;
  const f = 1 / Math.tan(fov / 2);
  const nx = ((f / (cw / ch)) * (v[0]! * x + v[4]! * y + v[8]! * z + v[12]!)) / -vz + lens[0]!;
  const ny = (f * (v[1]! * x + v[5]! * y + v[9]! * z + v[13]!)) / -vz + lens[1]!;
  out[0] = ((nx + 1) / 2) * cw;
  out[1] = ((1 - ny) / 2) * ch;
  return true;
}

/** True when a tower other than the anchor's own stands between the eye and the anchor (local units). */
export function occluded(eye: V3, p: V3, solids: Solid[]): boolean {
  for (const s of solids) {
    if (Math.hypot(p[0] - s.x, p[2] - s.z) < s.r) continue;
    for (let k = 1; k < 24; k++) {
      const t = k / 24;
      const x = eye[0] + (p[0] - eye[0]) * t, y = eye[1] + (p[1] - eye[1]) * t, z = eye[2] + (p[2] - eye[2]) * t;
      if (y < s.top && Math.hypot(x - s.x, z - s.z) < s.r) return true;
    }
  }
  return false;
}

export interface Bounds {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Placed {
  postX: number;
  footY: number;
  post: number;
  boxX: number;
  boxY: number;
  clamped: boolean;
}

/** The T: post up from the roof, box centred on its top; slid (a little) inside `bounds`, else null. */
export function placeBanner(foot: { x: number; y: number }, size: { w: number; h: number }, post: number, bounds: Bounds): Placed | null {
  const { l, t, r, b } = bounds;
  if (foot.x < l || foot.x > r || foot.y < t || foot.y > b) return null;
  const len = Math.min(post, foot.y - t - size.h);
  if (len < MIN_POST) return null;
  const ideal = foot.x - size.w / 2;
  const boxX = Math.max(l, Math.min(r - size.w, ideal));
  if (r - l < size.w || Math.abs(boxX - ideal) > size.w * MAX_SHIFT) return null;
  return { postX: foot.x, footY: foot.y, post: len, boxX, boxY: foot.y - len - size.h, clamped: boxX !== ideal };
}

export interface BannerView {
  el: HTMLElement;
  size(name: string, sub?: string): { w: number; h: number };
  show(name: string, sub: string | undefined, ph: Phase, at: Placed): void;
  hide(): void;
}

/** The overlay: decorative (aria-hidden), under the page and over the canvas; per-variant looks in global.css. */
export function mountBanner(variant: Variant): BannerView {
  const el = document.createElement("div");
  el.className = "tour-banner pair";
  el.dataset.variant = variant;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<i class="tb-post"></i><i class="tb-foot"></i><div class="tb-box"><div class="tb-card"><span class="tb-name"></span><span class="tb-sub"></span></div></div>';
  const post = el.children[0] as HTMLElement, foot = el.children[1] as HTMLElement, box = el.children[2] as HTMLElement;
  const label = box.querySelector<HTMLElement>(".tb-name")!, subEl = box.querySelector<HTMLElement>(".tb-sub")!;
  const sizes = new Map<string, { w: number; h: number }>();
  let shown = "", css = "", footW = 0, footH = 0;
  const setName = (name: string, sub = "") => {
    if (label.textContent !== name) label.textContent = name;
    if (subEl.textContent !== sub) subEl.textContent = sub;
    subEl.hidden = !sub;
  };
  const hide = () => {
    if (!shown && el.style.visibility === "hidden") return;
    shown = css = "";
    el.style.visibility = "hidden";
    delete el.dataset.name;
    delete el.dataset.phase;
  };
  hide();
  return {
    el,
    size(name, sub) {
      const k = `${name}|${innerWidth >= 768}`;
      let s = sizes.get(k);
      if (!s) {
        setName(name, sub);
        s = { w: box.offsetWidth, h: box.offsetHeight };
        if (s.w) sizes.set(k, s);
      }
      return s;
    },
    show(name, sub, ph, at) {
      setName(name, sub);
      if (!footW) [footW, footH] = [foot.offsetWidth, foot.offsetHeight];
      // Post centre is px + 0.5; the box's integer width keeps its centre within half a pixel of that.
      const px = Math.round(at.postX - 0.5), fy = Math.round(at.footY), len = Math.round(at.post);
      const bx = Math.round(at.boxX), by = fy - len - box.offsetHeight;
      const c = (50 * (1 - ph.box)).toFixed(2);
      const next = `${px},${fy},${len},${bx},${ph.line.toFixed(3)},${c},${ph.alpha.toFixed(3)}`;
      if (next === css && shown === name) return;
      css = next;
      shown = name;
      el.style.visibility = "";
      el.style.opacity = String(ph.alpha);
      post.style.height = `${len}px`;
      post.style.transform = `translate(${px}px, ${fy - len}px) scaleY(${ph.line.toFixed(3)})`;
      foot.style.transform = `translate(${px + 0.5 - footW / 2}px, ${fy - footH / 2}px)`;
      foot.style.opacity = String(clamp01(ph.line * 3));
      box.style.transform = `translate(${bx}px, ${by}px)`;
      // Opens from the post outward; the clip widens past the edges with the box so a glow isn't cut off.
      box.style.clipPath = ph.box >= 1 ? "" : `inset(-24px calc(${c}% - ${(24 * ph.box).toFixed(1)}px))`;
      box.style.visibility = ph.box > 0 ? "" : "hidden";
      box.style.setProperty("--tb-text", String(clamp01((ph.box - 0.55) / 0.45)));
      el.dataset.name = name;
      el.dataset.phase = ph.box >= 1 ? "hold" : ph.box > 0 ? "box" : "post";
      el.dataset.clamped = String(at.clamped);
    },
    hide,
  };
}
