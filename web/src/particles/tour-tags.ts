// Every named landmark in view gets its survey tag: which anchor each takes, how they keep clear of
// each other, and when one opens or closes. Pure; the director feeds it the projected camera.
import { BANNER, bannerPhase, collapsePhase, fits, layTag, type Anchor, type Bounds, type Metrics, type Phase, type Tag } from "./tour-banner";

/** Seconds and px. `enter`: how long a landmark must keep a place before its tag opens; `gap` tolerated inside that;
 *  `grace`: how long a hidden anchor may linger; `stack`: how far each shifted variant lifts or lengthens a leader. */
export const TAGS = { enter: 0.35, gap: 0.15, grace: 0.4, minShow: BANNER.minHold, stack: 30, steps: 4, pad: 4 };

/** Every labelled landmark at once: the pilot's "Building names" switch. */
export const NAMES_CAP = 16;

/** The intro zoom is not labelled: tags start once the camera reaches the first stop (owner). */
export const arrivedAtFirst = (firstT0: number | undefined, t: number) => firstT0 === undefined || t >= firstT0;

/** Most tags at once: phones stay legible and cheap, wide screens show the whole skyline. */
export const tagCap = (vw: number) => (vw < 768 ? 4 : vw < 1100 ? 6 : 8);

const hit = (a: Bounds, b: Bounds) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** What a tag occupies: its padded box, the crosshair, and each leader leg. Two tags clash when any pair overlaps. */
export function shapes(t: Tag, pad = TAGS.pad): Bounds[] {
  const p = t.path;
  const out: Bounds[] = [{ l: t.bx - pad, t: t.by - pad, r: t.bx + t.w + pad, b: t.by + t.h + pad }, { l: p[0]! - 7, t: p[1]! - 7, r: p[0]! + 7, b: p[1]! + 7 }];
  for (let i = 0; i + 3 < p.length; i += 2) out.push({ l: Math.min(p[i]!, p[i + 2]!) - 3, t: Math.min(p[i + 1]!, p[i + 3]!) - 3, r: Math.max(p[i]!, p[i + 2]!) + 3, b: Math.max(p[i + 1]!, p[i + 3]!) + 3 });
  return out;
}

export const clashes = (t: Tag, taken: Bounds[]) => shapes(t).some((a) => taken.some((b) => hit(a, b)));

export interface Opt {
  tag: Tag;
  anchor: Anchor;
  /** Stack step: 0 is the plain leader, each more lifts a T/elbow or lengthens a side leader. */
  k: number;
}

export interface OptIn {
  anchors: Anchor[];
  /** Screen foot of the roof (-1) or body point `at`; null when it is behind the eye or faded out. */
  foot: (at: number) => { x: number; y: number } | null;
  /** False when another building stands in front of that point. */
  seen: (at: number) => boolean;
  size: { w: number; h: number };
  m: Metrics;
  b: Bounds;
  sticky?: { anchor: Anchor; k: number } | undefined;
  /** An open tag may sit on a hidden point as a last resort (it then closes after a grace). */
  hidden?: boolean;
  /** Last resort for the presented stop: the same anchors, hidden or not, in these wider bounds. */
  wide?: Bounds | undefined;
}

const same = (a: Anchor, b: Anchor) => a.kind === b.kind && a.at === b.at && a.dir === b.dir;
export const stacked = (m: Metrics, k: number): Metrics => ({ post: m.post + k * TAGS.stack, run: m.run, rise: m.rise + k * TAGS.stack, lead: m.lead + k * TAGS.stack });

/** Tags in preference order: the one already shown (so nothing slides), then roof T, elbows, sides on visible points,
 *  each plain before stacked; hidden points only when `hidden`. A half-hidden building thus takes a visible body anchor. */
export function* tagOptions(i: OptIn): Generator<Opt> {
  const one = (anchor: Anchor, k: number, b = i.b): Opt | null => {
    const f = i.foot(anchor.at);
    if (!f) return null;
    const tag = layTag(anchor, f, i.size, stacked(i.m, k), b);
    return fits(tag, b) ? { tag, anchor, k } : null;
  };
  if (i.sticky) {
    const o = i.seen(i.sticky.anchor.at) || i.hidden ? one(i.sticky.anchor, i.sticky.k) : null;
    if (o) yield o;
  }
  for (const pass of i.hidden ? [true, false] : [true]) {
    for (const anchor of i.anchors) {
      if (i.seen(anchor.at) !== pass) continue;
      for (let k = 0; k < TAGS.steps; k++) {
        if (i.sticky && k === i.sticky.k && same(anchor, i.sticky.anchor)) continue;
        const o = one(anchor, k);
        if (o) yield o;
      }
    }
  }
  if (i.wide) {
    for (const hiddenToo of [false, true]) {
      for (const anchor of i.anchors) {
        if (i.seen(anchor.at) === hiddenToo) continue;
        for (let k = 0; k < TAGS.steps; k++) {
          const o = one(anchor, k, i.wide);
          if (o) yield o;
        }
      }
    }
  }
}

export interface Item<T extends { tag: Tag }> {
  key: string;
  /** Lower is first (see `tierOf`): open tags before any waiting one, so a newcomer never pushes a shown tag aside. */
  tier: number;
  /** An open tag's drawn tag: if it loses its place it still closes there, so later items keep clear of it. */
  stale?: Tag | null | undefined;
  /** Eye distance: nearer is more important. */
  dist: number;
  options: () => Iterable<T>;
}

/** Greedy by importance: each item takes its first option that clears `fixed` (UI, closing tags) and every tag already placed;
 *  an item with none is left out, so the least important or farthest is what goes when room runs out. */
export function declutter<T extends { tag: Tag }>(items: Item<T>[], cap: number, fixed: Bounds[]): Map<string, T> {
  const taken = [...fixed];
  const out = new Map<string, T>();
  for (const it of [...items].sort((a, b) => a.tier - b.tier || a.dist - b.dist || (a.key < b.key ? -1 : 1))) {
    if (out.size >= cap) break;
    let won = false;
    for (const o of it.options()) {
      if (clashes(o.tag, taken)) continue;
      taken.push(...shapes(o.tag));
      out.set(it.key, o);
      won = true;
      break;
    }
    if (!won && it.stale) taken.push(...shapes(it.stale));
  }
  return out;
}

/** An open tag that lost its place and now overlaps what was placed: it must vanish this frame, not animate out over it. */
export const mustCut = (stale: Tag | null | undefined, placed: Iterable<{ tag: Tag }>) => {
  if (!stale) return false;
  for (const o of placed) if (clashes(stale, shapes(o.tag))) return true;
  return false;
};

/** pending: has a place but has not kept it long enough; open: drawn; closing: the box shuts and the leader retracts. */
export interface Life {
  st: "pending" | "open" | "closing";
  at: number;
  lost: number | null;
  from?: Phase;
}

/** yes: placed and seen; soft: placed but its anchor is hidden; no: no place (or off screen);
 *  wait: placed, but the route says the place will not last, so a waiting tag does not open yet. */
export type Ok = "yes" | "soft" | "no" | "wait";

/** True when `holds(dt)` stays true across the next `ahead` s (sampled every `every`): the place outlasts the minimum show. */
export function keeps(holds: (dt: number) => boolean, ahead = TAGS.minShow + 0.2, every = 0.25): boolean {
  for (let dt = every; dt <= ahead + 1e-9; dt += every) if (!holds(dt)) return false;
  return true;
}

const CLOSING = BANNER.close + BANNER.drop;

/** One landmark's tag life. Opening needs `enter` s of unbroken places (a `gap` is forgiven); a hidden anchor lingers
 *  `grace` s and never before `minShow`; no place at all closes it at once, since the room is gone. */
export function step(l: Life | undefined, ok: Ok, t: number, reduce = false, enter = TAGS.enter): Life | undefined {
  if (!l) return ok === "yes" ? { st: "pending", at: t, lost: null } : undefined;
  if (l.st === "closing") return t - l.at > CLOSING ? undefined : l;
  if (l.st === "pending") {
    if (ok === "wait") return { ...l, lost: null };
    if (ok === "yes") return t - l.at >= enter ? { st: "open", at: t, lost: null } : { ...l, lost: null };
    const lost = l.lost ?? t;
    return t - lost > TAGS.gap ? undefined : { ...l, lost };
  }
  if (ok === "yes" || ok === "wait") return { ...l, lost: null };
  const lost = l.lost ?? t;
  if (ok === "soft" && (t - lost < TAGS.grace || t - l.at < TAGS.minShow)) return { ...l, lost };
  return { st: "closing", at: t, lost: null, from: bannerPhase(t - l.at, Infinity, reduce) ?? { line: 1, box: 1, alpha: 1 } };
}

export function lifePhase(l: Life, t: number, reduce = false): Phase | null {
  if (l.st === "pending") return null;
  return l.st === "open" ? bannerPhase(t - l.at, Infinity, reduce) : collapsePhase(l.from!, t - l.at);
}

/** 0 the presented stop (always tagged, owner), 1 a tag still inside its minimum show, 2 any open tag, 3 waiting to open. */
export const tierOf = (l: Life | undefined, presented: boolean, t: number) => (presented ? 0 : l?.st === "open" ? (t - l.at < TAGS.minShow ? 1 : 2) : 3);
