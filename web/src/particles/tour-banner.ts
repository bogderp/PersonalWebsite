// The fly-by's roof banner: a post grows from the toured landmark's roof centre and a name box opens about its top.
import type { Solid, Stop, V3 } from "./flight";

/** Seconds. A banner starts `lead` before its pass, while the approach still frames the whole landmark (a push can carry its roof off the top). */
export const BANNER = { lead: 1.2, grow: 0.35, open: 0.25, hold: 3, close: 0.25, drop: 0.3, fade: 0.25 };
/** Shortest post (px) before the box gives up rather than sit on the roof. */
const MIN_POST = 12;
/** How far off-centre (share of box width) the box may slide at an edge; further would read as a flag. */
const MAX_SHIFT = 0.25;

export interface Phase {
  line: number;
  box: number;
  alpha: number;
}

const out3 = (u: number) => 1 - (1 - u) ** 3;
const inOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function bannerPhase(age: number, hold = BANNER.hold, reduce = false): Phase | null {
  const { grow, open, close, drop, fade } = BANNER;
  const t1 = grow, t2 = t1 + open, t3 = t2 + hold, t4 = t3 + close, end = t4 + drop;
  if (age < 0 || age > end) return null;
  if (reduce) return { line: 1, box: 1, alpha: clamp01(Math.min(age, end - age) / fade) };
  const line = age < t1 ? out3(age / grow) : age <= t4 ? 1 : 1 - inOut((age - t4) / drop);
  const box = age < t1 || age > t4 ? 0 : age < t2 ? out3((age - t1) / open) : age <= t3 ? 1 : 1 - inOut((age - t3) / close);
  return { line, box, alpha: 1 };
}

export interface Current {
  key: string;
  age: number;
  hold: number;
}

/** The named stop whose banner is up at flight time `t`; its hold is cut so it ends before the next one starts. */
export function bannerAt(stops: Stop[], t: number, named: (key: string) => boolean): Current | null {
  const { lead, grow, open, close, drop } = BANNER;
  for (let i = stops.length - 1; i >= 0; i--) {
    const s = stops[i]!;
    const start = s.t0 - lead;
    if (start > t || !named(s.key)) continue;
    const next = stops.slice(i + 1).find((n) => named(n.key));
    const room = next ? next.t0 - lead - start - (grow + open + close + drop) - 0.1 : Infinity;
    const hold = Math.max(0.6, Math.min(BANNER.hold, room));
    return bannerPhase(t - start, hold) ? { key: s.key, age: t - start, hold } : null;
  }
  return null;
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
  size(name: string): { w: number; h: number };
  show(name: string, ph: Phase, at: Placed, vis: number): void;
  hide(): void;
}

/** The overlay: decorative (aria-hidden), under the page and over the canvas; styles in global.css. */
export function mountBanner(): BannerView {
  const el = document.createElement("div");
  el.className = "tour-banner pair";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<i class="tb-post"></i><i class="tb-foot"></i><div class="tb-box"><span class="tb-name"></span></div>';
  const post = el.children[0] as HTMLElement, foot = el.children[1] as HTMLElement, box = el.children[2] as HTMLElement;
  const label = box.firstElementChild as HTMLElement;
  const sizes = new Map<string, { w: number; h: number }>();
  let shown = "", css = "";
  const setName = (name: string) => {
    if (label.textContent !== name) label.textContent = name;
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
    size(name) {
      let s = sizes.get(name);
      if (!s) {
        setName(name);
        s = { w: box.offsetWidth, h: box.offsetHeight };
        if (s.w) sizes.set(name, s);
      }
      return s;
    },
    show(name, ph, at, vis) {
      setName(name);
      // Post centre is px + 0.5; the box's integer width keeps its centre within half a pixel of that.
      const px = Math.round(at.postX - 0.5), fy = Math.round(at.footY), len = Math.round(at.post);
      const bx = Math.round(at.boxX), by = fy - len - box.offsetHeight;
      const c = (50 * (1 - ph.box)).toFixed(2);
      const next = `${px},${fy},${len},${bx},${ph.line.toFixed(3)},${c},${(ph.alpha * vis).toFixed(3)}`;
      if (next === css && shown === name) return;
      css = next;
      shown = name;
      el.style.visibility = "";
      el.style.opacity = String(ph.alpha * vis);
      post.style.height = `${len}px`;
      post.style.transform = `translate(${px}px, ${fy - len}px) scaleY(${ph.line.toFixed(3)})`;
      foot.style.transform = `translate(${px - 2}px, ${fy - 2.5}px)`;
      foot.style.opacity = String(clamp01(ph.line * 3));
      box.style.transform = `translate(${bx}px, ${by}px)`;
      box.style.clipPath = ph.box >= 1 ? "" : `inset(0 ${c}% 0 ${c}%)`;
      box.style.visibility = ph.box > 0 ? "" : "hidden";
      label.style.opacity = String(clamp01((ph.box - 0.55) / 0.45));
      el.dataset.name = name;
      el.dataset.phase = ph.box >= 1 ? "hold" : ph.box > 0 ? "box" : "post";
      el.dataset.clamped = String(at.clamped);
    },
    hide,
  };
}
