// The fly-by's survey tag: a dashed leader from a crosshair on the toured landmark to a box with its name.
import type { Solid, Stop, V3 } from "./flight";

/** Seconds. `lead`: the tag may start this long before the pass, once the camera is closing on the landmark. */
export const BANNER = { grow: 0.18, open: 0.14, hold: 3, minHold: 1, close: 0.1, drop: 0.14, fade: 0.25, gap: 0.3, lead: 1 };
/** Look-ahead sample spacing (s); the planning bounds carry a few px of margin for the motion between samples. */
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

/** The normal close and retract, started early from phase `from` when the anchor leaves view unplanned (scroll, resize). */
export function collapsePhase(from: Phase, u: number): Phase | null {
  const close = from.box > 0 ? BANNER.close : 0;
  if (u < 0 || u > close + BANNER.drop) return null;
  const box = u < close ? from.box * (1 - inOut(u / close)) : 0;
  const line = u < close ? from.line : from.line * (1 - inOut((u - close) / BANNER.drop));
  return { line, box, alpha: from.alpha };
}

/** t: post up from the roof; elbow: sideways then up from the body; side: straight across from the body. */
export type Kind = "t" | "elbow" | "side";
/** `at` -1 is the roof anchor, else an index into the label's body points; `dir` is the side the box goes to. */
export interface Anchor {
  kind: Kind;
  at: number;
  dir: 1 | -1;
  /** Last resort: fit the wider `widen` bounds so a fast sweep still gets its tag. */
  wide?: boolean;
}

/** The planning bounds with a little more room (never past an 8 px viewport margin, the crosshair's half width). */
export const widen = (b: { l: number; t: number; r: number; b: number }, vw: number, vh: number) => ({ l: Math.max(8, b.l - 24), t: b.t - 8, r: Math.min(vw - 8, b.r + 24), b: Math.min(vh - 8, b.b + 24) });

/** Leader lengths (px): T post, elbow run and rise, side lead. */
export interface Metrics {
  post: number;
  run: number;
  rise: number;
  lead: number;
}

export interface Bounds {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Tag {
  kind: Kind;
  dir: 1 | -1;
  /** Leader polyline from the foot: x0,y0,x1,y1[,x2,y2]. */
  path: number[];
  bx: number;
  by: number;
  w: number;
  h: number;
}

/** The tag's geometry for an anchor whose foot projects to `foot`; the box always lies past the leader's end.
 *  With bounds, an elbow's run shortens (never below m.run) to keep its box on screen (narrow phones). */
export function layTag(a: Anchor, foot: { x: number; y: number }, size: { w: number; h: number }, m: Metrics, b?: Bounds): Tag {
  const { x, y } = foot, { w, h } = size, d = a.dir;
  if (a.kind === "side") {
    const ex = x + d * m.lead;
    return { kind: "side", dir: d, path: [x, y, ex, y], bx: d > 0 ? ex : ex - w, by: y - h / 2, w, h };
  }
  const t = a.kind === "t", top = y - (t ? m.post : m.rise);
  // Leaders always meet the bottom middle (owner); a narrow screen moves the elbow's run, never the attach point.
  let ex = t ? x : x + d * (m.run + w / 2);
  const slid = b && !t ? Math.min(Math.max(ex, b.l + w / 2), b.r - w / 2) : ex;
  if (d * (slid - x) >= m.run) ex = slid;
  return { kind: a.kind, dir: d, path: t ? [x, y, x, top] : [x, y, ex, y, ex, top], bx: ex - w / 2, by: top - h, w, h };
}

/** Where the leader meets a T or elbow box, as a share of its width: the box grows from there. */
export function attachAt(t: Tag): number {
  const ex = t.path[t.path.length - 2]!;
  return t.w > 0 ? Math.min(1, Math.max(0, (ex - t.bx) / t.w)) : 0.5;
}

/** Foot and whole box inside the bounds; the leader runs between them, so it is too. */
export function fits(t: Tag, b: Bounds): boolean {
  const [fx, fy] = t.path as [number, number];
  return fx >= b.l && fx <= b.r && fy >= b.t && fy <= b.b && t.bx >= b.l && t.bx + t.w <= b.r && t.by >= b.t && t.by + t.h <= b.b;
}

/** Owner's order: the roof T, then an elbow off the body, then a straight side leader; `away` = the side clear of the copy. */
export function candidates(body: number, away: 1 | -1): Anchor[] {
  const out: Anchor[] = [{ kind: "t", at: -1, dir: 1 }];
  for (const kind of ["elbow", "side"] as const) for (let at = 0; at < body; at++) for (const dir of [away, -away as 1 | -1]) out.push({ kind, at, dir });
  return out;
}

export interface Slot {
  start: number;
  hold: number;
}

/** Start and hold for a run that ends by `until`, inside one run of passing samples: the full hold centred in it, else the longest. */
export function fitSlot(from: number, until: number, ok: (t: number) => boolean, step = STEP): Slot | null {
  const fixed = runTime(0), full = runTime(BANNER.hold);
  const n = Math.floor((until - from) / step + 1e-9);
  let best: Slot | null = null;
  let a = -1;
  for (let i = 0; i <= n + 1; i++) {
    const good = i <= n && ok(from + i * step);
    if (good && a < 0) a = i;
    if (good || a < 0) continue;
    const t0 = from + a * step, span = (i - 1 - a) * step;
    a = -1;
    const h = Math.min(BANNER.hold, span - fixed);
    if (h < BANNER.minHold - 1e-9) continue;
    // Centred, so the hold lands mid-pass rather than on the approach.
    if (h >= BANNER.hold - 1e-9) return { start: t0 + Math.round((span - full) / 2 / step) * step, hold: BANNER.hold };
    if (!best || h > best.hold) best = { start: t0, hold: h };
  }
  return best;
}

/** short: the pass is too brief for a tag; hidden: no anchor stays on screen long enough;
 *  blocked: unused; a tower in the way no longer stops a tag. */
export type Skip = "short" | "hidden" | "blocked";
export type Pick = { slot: Slot; anchor: Anchor } | { skip: Skip };

/** The first anchor in preference order that holds the full time; else the longest hold; else why none. */
export function pickTag(from: number, until: number, cands: Anchor[], ok: (a: Anchor, t: number) => boolean): Pick {
  if (until - from < runTime(BANNER.minHold) - 1e-9) return { skip: "short" };
  let best: { slot: Slot; anchor: Anchor } | null = null;
  for (const anchor of cands) {
    const slot = fitSlot(from, until, (t) => ok(anchor, t));
    if (!slot) continue;
    if (slot.hold >= BANNER.hold - 1e-9) return { slot, anchor };
    if (!best || slot.hold > best.slot.hold + 1e-9) best = { slot, anchor };
  }
  return best ?? { skip: "hidden" };
}

/** Prefers anchors in a clear line of sight (`ok` true); else lets a tag sit over the tower in the way ("occ").
 *  `early` is a fallback start, before the camera has settled, so every stop still gets a tag. */
export function pickClear(from: number, until: number, cands: Anchor[], ok: (a: Anchor, t: number) => boolean | "occ", early = from): Pick {
  const first = pickOnce(from, until, cands, ok);
  if (!("skip" in first)) return first;
  const second = early < from ? pickOnce(early, until, cands, ok) : first;
  return "skip" in second ? pickOnce(Math.min(early, from), until, cands.map((a) => ({ ...a, wide: true })), ok) : second;
}

function pickOnce(from: number, until: number, cands: Anchor[], ok: (a: Anchor, t: number) => boolean | "occ"): Pick {
  const clear = pickTag(from, until, cands, (a, t) => ok(a, t) === true);
  if (!("skip" in clear) && clear.slot.hold >= BANNER.hold - 1e-9) return clear;
  const any = pickTag(from, until, cands, (a, t) => ok(a, t) !== false);
  if ("skip" in any) return "skip" in clear ? any : clear;
  return "skip" in clear || any.slot.hold > clear.slot.hold + 1e-9 ? any : clear;
}

/** While the camera presents a stop: from just before it arrives until its pass ends and it turns for the next. */
export const focusWindow = (s: Stop): [number, number] => [s.t0 - BANNER.lead, s.t1];

/** First time from `from` on that the eye is within `k` x its distance at arrival `t0`: a fast approach is still far off. */
export function arrived(from: number, t0: number, dist: (t: number) => number, k = 1.35): number {
  const near = dist(t0) * k;
  for (let t = from; t < t0; t += STEP) if (dist(t) <= near) return t;
  return Math.max(from, t0);
}

export interface Booking {
  key: string;
  t0: number;
  slot: Slot | null;
  anchor?: Anchor;
  skip?: Skip;
}

export interface Current {
  key: string;
  age: number;
  hold: number;
  anchor: Anchor;
}

/** Books the named stops starting within `horizon` of `now`, each inside its focus window and after the last tag ends. */
export function book(prev: Booking[], stops: Stop[], named: (key: string) => boolean, choose: (s: Stop, from: number, until: number) => Pick, now: number, horizon = 20): Booking[] {
  // A cut route (watch booked, Studio fly) removes stops; their bookings must not outlive them.
  const live = prev.filter((b) => stops.some((s) => s.key === b.key && s.t0 === b.t0));
  const out = live.filter((b, i) => i === live.length - 1 || !b.slot || b.slot.start + runTime(b.slot.hold) > now - 1);
  const done = out.at(-1)?.t0 ?? -Infinity;
  for (const s of stops) {
    if (s.t0 <= done || !named(s.key)) continue;
    if (s.t0 > now + horizon) break;
    const l = out.findLast((b) => b.slot)?.slot;
    const [w0, w1] = focusWindow(s);
    const from = Math.max(now + STEP, l ? l.start + runTime(l.hold) + BANNER.gap : -Infinity, w0);
    const p = choose(s, from, w1);
    out.push("slot" in p ? { key: s.key, t0: s.t0, slot: p.slot, anchor: p.anchor } : { key: s.key, t0: s.t0, slot: null, skip: p.skip });
  }
  return out;
}

/** Drops bookings not yet started (the view changed), keeping a running tag. */
export function rebook(prev: Booking[], now: number): Booking[] {
  let k = -1;
  prev.forEach((b, i) => {
    if (b.slot && b.slot.start <= now) k = i;
  });
  return prev.slice(0, k + 1);
}

export function slotAt(bookings: Booking[], t: number): Current | null {
  for (const b of bookings) if (b.slot && b.anchor && t >= b.slot.start && t <= b.slot.start + runTime(b.slot.hold)) return { key: b.key, age: t - b.slot.start, hold: b.slot.hold, anchor: b.anchor };
  return null;
}

/** Mirrors the shader's near-plane fade (smoothstep from 0.1 to `near`): a dot this close is dimming out. */
export const faded = (w: number, near: number) => w < 0.1 + 0.9 * (near - 0.1);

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

export interface BannerView {
  el: HTMLElement;
  size(name: string, sub?: string): { w: number; h: number };
  show(key: string, name: string, sub: string | undefined, ph: Phase, tag: Tag): void;
  hide(): void;
}

/** The overlay: decorative (aria-hidden), under the page and over the canvas; the look lives in global.css. */
export function mountBanner(): BannerView {
  const el = document.createElement("div");
  el.className = "tour-banner pair";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<i class="tb-leg"></i><i class="tb-leg"></i><i class="tb-foot"></i><div class="tb-box"><span class="tb-name"></span><span class="tb-sub"></span></div>';
  const legs = [el.children[0] as HTMLElement, el.children[1] as HTMLElement];
  const foot = el.children[2] as HTMLElement, box = el.children[3] as HTMLElement;
  const label = box.querySelector<HTMLElement>(".tb-name")!, subEl = box.querySelector<HTMLElement>(".tb-sub")!;
  const sizes = new Map<string, { w: number; h: number }>();
  let shown = "", css = "", footW = 0;
  const setName = (name: string, sub = "") => {
    if (label.textContent !== name) label.textContent = name;
    if (subEl.textContent !== sub) subEl.textContent = sub;
    subEl.hidden = !sub;
  };
  const hide = () => {
    if (!shown && el.style.visibility === "hidden") return;
    shown = css = "";
    el.style.visibility = "hidden";
    for (const k of ["key", "name", "phase", "kind", "dir"]) delete el.dataset[k];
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
    show(key, name, sub, ph, tag) {
      setName(name, sub);
      footW ||= foot.offsetWidth;
      const p = tag.path.map(Math.round);
      const next = `${p},${Math.round(tag.bx)},${Math.round(tag.by)},${ph.line.toFixed(3)},${ph.box.toFixed(3)},${ph.alpha.toFixed(3)}`;
      if (next === css && shown === name) return;
      css = next;
      shown = name;
      el.style.visibility = "";
      el.style.opacity = String(ph.alpha);
      // The leader draws out from the foot along its legs in turn; each leg is clipped, so its dashes never stretch.
      const lens = [0, 1].map((i) => (p.length > 2 * i + 2 ? Math.abs(p[2 * i + 2]! - p[2 * i]!) + Math.abs(p[2 * i + 3]! - p[2 * i + 1]!) : 0));
      let drawn = ph.line * (lens[0]! + lens[1]!);
      legs.forEach((leg, i) => {
        const len = lens[i]!;
        const u = len ? clamp01(drawn / len) : 0;
        drawn -= len;
        leg.style.visibility = len && u > 0 ? "" : "hidden";
        if (!len) return;
        const [x0, y0, x1, y1] = [p[2 * i]!, p[2 * i + 1]!, p[2 * i + 2]!, p[2 * i + 3]!];
        const flat = y0 === y1, cut = `${((1 - u) * 100).toFixed(1)}%`;
        leg.className = `tb-leg ${flat ? "h" : "v"}`;
        leg.style.width = flat ? `${len}px` : "";
        leg.style.height = flat ? "" : `${len}px`;
        leg.style.transform = `translate(${Math.min(x0, x1)}px, ${Math.min(y0, y1)}px)`;
        // Revealed from the foot's end: vertical legs only ever rise.
        leg.style.clipPath = u >= 1 ? "" : flat ? (x1 > x0 ? `inset(0 ${cut} 0 0)` : `inset(0 0 0 ${cut})`) : `inset(${cut} 0 0 0)`;
      });
      foot.style.transform = `translate(${p[0]! - footW / 2}px, ${p[1]! - footW / 2}px)`;
      foot.style.opacity = String(clamp01(ph.line * 3));
      box.style.transform = `translate(${Math.round(tag.bx)}px, ${Math.round(tag.by)}px)`;
      // Grows out of the point the leader meets: on the bottom edge (T, elbow) or the near edge's middle (side).
      const c = (1 - ph.box) * 100, half = c / 2;
      const f = attachAt(tag);
      const ins = tag.kind !== "side" ? [c, (1 - f) * c, 0, f * c] : tag.dir > 0 ? [half, c, half, 0] : [half, 0, half, c];
      box.style.clipPath = ph.box >= 1 ? "" : `inset(${ins.map((v) => `${v.toFixed(1)}%`).join(" ")})`;
      box.style.visibility = ph.box > 0 ? "" : "hidden";
      box.style.setProperty("--tb-text", String(clamp01((ph.box - 0.55) / 0.45)));
      el.dataset.name = name;
      el.dataset.key = key;
      el.dataset.kind = tag.kind;
      el.dataset.dir = String(tag.dir);
      el.dataset.phase = ph.box >= 1 ? "hold" : ph.box > 0 ? "box" : "post";
    },
    hide,
  };
}
