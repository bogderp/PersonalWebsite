// /making-of's light particle profile: one main-thread engine and one fixed model the text scrolls past (owner).
// The section that owns the reading line picks the formation; the morph runs on the clock, never on scroll.
import type { Engine as EngineT, FormationDef, FormationId, FrameInput, Side } from "../particles";
import { whenIdle } from "./boot";

// A diagram key (`data-mk-art` / `data-mk-want`) and its shapes; the dot budget's two tiers morph on its toggle.
const ART: Record<string, FormationId[]> = {
  fork: ["fork"],
  budget: ["dot-budget", "dot-budget-full"],
  city: ["city"],
  sky: ["sky"],
  ship: ["ship"],
  fleet: ["fleet"],
};

const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const FORM_S = 2.6;
const MORPH_S = 1.1;
// Springs still travel after the clock ends; "settled" waits for them in sim time, which trails the wall below 20 fps.
const SETTLE_S = 0.5;
// A section must hold the line this long before it retargets, so a fling skips what it passes.
const DWELL_S = 0.15;
const LINE = 0.4;
const BAND = 0.06;
// The page needs far fewer dots than the city; 320² keeps a phone's build under a frame budget.
const MAX_SIZE = 320;
// Phones dock the model in a band at the bottom; copy fades in over FADE px above it.
const DOCK_FRAC = 0.4;
const FADE = 72;
// After the last copy clears the fade, the band rides up with the page this far (share of the band).
const RELEASE = 0.6;

export interface Section {
  el: HTMLElement;
  /** Diagram key this section shows; null lets the dots fall back to the faint field. */
  want: string | null;
}

/** The diagram key for a `data-formation` value, which may name the key or one of its formations. */
export const artOf = (v: string | undefined): string | null =>
  !v ? null : v in ART ? v : (Object.keys(ART).find((key) => ART[key]!.includes(v as FormationId)) ?? null);

/**
 * Reading-order sections and the diagram each wants, from `data-formation`. A chapter in `data-records`
 * without one keeps the diagram above it; any other untagged section lets the dots go back to the field.
 */
export function sectionsIn(root: ParentNode): Section[] {
  const els = [...root.querySelectorAll<HTMLElement>("[data-cold-open],[data-formation],[data-records] > *,main > section")];
  const leaves = els.filter((el) => !els.some((o) => o !== el && el.contains(o)));
  let last: string | null = null;
  return leaves.map((el) => {
    const art = artOf(el.dataset.formation);
    last = art ?? (el.parentElement?.matches("[data-records]") ? last : null);
    return { el, want: last };
  });
}

/**
 * The section owning the reading line. Each one's zone runs from the previous section's bottom to its own,
 * so gaps belong to what follows; `cur` holds while the line stays within `band` of its zone.
 */
export function pickSection(bottoms: number[], cur: number, line: number, band: number): number {
  const n = bottoms.length;
  if (!n) return -1;
  const top = (i: number) => (i === 0 ? -Infinity : bottoms[i - 1]!);
  if (cur >= 0 && cur < n && top(cur) <= line + band && bottoms[cur]! > line - band) return cur;
  for (let i = 0; i < n; i++) if (bottoms[i]! > line) return i;
  return n - 1;
}

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Phone pattern: the model is docked in a band at the bottom of the viewport. */
  low: boolean;
}

/**
 * Where the fixed model sits. Wide screens: the column right of the copy. Narrower: the home page's phone
 * region (director.ts placeBeats), since single-column text leaves no column to scroll around.
 */
export function stageRegion(vw: number, vh: number, copyRight: number, colRight: number, inset = 0): Region {
  const left = Math.max(copyRight + 48, vw * 0.4);
  const w = colRight - left;
  if (vw >= 1024 && w >= 320) return { x: left + w / 2, y: vh / 2 + 16, w, h: vh - 152, low: false };
  const h = vh * DOCK_FRAC - inset - 12;
  return { x: vw / 2, y: vh - inset - 12 - h / 2, w: vw - 44, h, low: true };
}

/** Height of the docked band, safe-area inset included. */
export const dockHeight = (vh: number) => vh * DOCK_FRAC;

/** Scroll px the dock has ridden up: zero until the last copy's bottom (`end`, doc y) clears the fade, then 1:1. */
export function dockOffset(scrollY: number, end: number, vh: number, band: number): number {
  return Math.max(0, scrollY - (end - (vh - band - FADE)));
}

/** Extra page height below the last copy when no section follows it, so the dock can clear the fade and ride up. */
export const dockRunway = (band: number) => band + FADE + band * RELEASE;

/** Page height the dock needs between the last record and what follows, so that content scrolls in under the model. */
export const dockGap = (band: number) => band + FADE;

export interface Pose {
  yaw: number;
  pitch: number;
  zoom: number;
  /** Vertical drift in CSS px. */
  drift: number;
}

/** The docked model's pose as a pure function of scroll, so any scroll moves it; wall time never enters. */
export function scrollPose(y: number): Pose {
  return {
    yaw: 0.9 * Math.sin(y / 320),
    pitch: 0.24 * Math.sin(y / 560 + 1),
    zoom: 1 + 0.105 * Math.sin(y / 240 + 2),
    drift: 13.5 * Math.sin(y / 180),
  };
}

/** Ry(yaw) * Rx(pitch) as a column-major mat3 into `out`. */
export function rotYX(yaw: number, pitch: number, out: Float32Array): Float32Array {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
  out[0] = cy; out[1] = 0; out[2] = -sy;
  out[3] = sy * sx; out[4] = cx; out[5] = cy * sx;
  out[6] = sy * cx; out[7] = -sx; out[8] = cy * cx;
  return out;
}

// Phones: the diagram that fits each block of a record (0 is its title, then paragraphs), by record id.
// Anything not listed keeps the record's own diagram.
const BLOCK_ART: Record<string, string[]> = {
  "the-bar": ["fork", "fork"],
  rebuild: ["fork", "fork", "budget"],
  "engine-library": ["fork", "budget", "budget", "city"],
  motion: ["budget", "fleet", "ship"],
  deploy: ["ship", "ship", "ship", "fork"],
  "the-fleet": ["fleet", "fleet", "ship", "fleet"],
};

/** Diagram for block `j` of record `id`, whose own diagram is `want`. */
export const blockWant = (id: string | undefined, j: number, want: string | null): string | null =>
  want && id ? (BLOCK_ART[id]?.[j] ?? want) : want;

export interface Shown {
  slot: number;
  key: string | null;
}

/**
 * The model's timing, stepped once per frame with that frame's wall seconds, so a test can feed it any frame rate.
 * Intro, dwell and morph run on the wall; the settle runs on sim time (capped steps), as the springs do.
 */
export class MorphClock {
  from: Shown;
  to: Shown;
  /** Morph progress from `from` to `to`, 0..1. */
  p = 1;
  /** Wall seconds since the first frame. */
  t = 0;
  /** Sim seconds since the morph and intro ended. */
  since = 0;
  /** The section under the line; it becomes `want` once it has stayed DWELL_S. */
  held: number;
  heldFor = DWELL_S;
  want: string | null;

  constructor(cur: number, want: string | null, slotOf: (want: string | null) => number) {
    this.held = cur;
    this.want = want;
    this.from = this.to = { slot: slotOf(want), key: want };
  }

  /** `slotOf` is undefined while a diagram still builds; the step then names it in `missing` and keeps the current target. */
  step(wall: number, at: number, wantOf: (section: number) => string | null, slotOf: (want: string | null) => number | undefined) {
    const dt = Math.min(wall, 1 / 20);
    this.t += wall;
    if (at !== this.held) [this.held, this.heldFor] = [at, 0];
    this.heldFor += wall;
    if (this.heldFor >= DWELL_S) this.want = wantOf(this.held);
    const slot = slotOf(this.want);
    let missing: string | null | undefined;
    if (slot === undefined) missing = this.want;
    else if (slot !== this.to.slot) {
      if (slot === this.from.slot && this.p < 1) {
        // Back to where it came from: run the same morph in reverse rather than start a new one.
        [this.from, this.to, this.p] = [this.to, this.from, 1 - this.p];
      } else {
        // Mid-morph, the half it is nearer becomes the start; the springs carry the dots on without a jump.
        if (this.p >= 0.5) [this.from, this.p] = [this.to, 0];
        this.to = { slot, key: this.want };
      }
      this.since = 0;
    }
    this.p = Math.min(1, this.p + wall / MORPH_S);
    if (this.p >= 1 && this.t >= FORM_S) this.since += dt;
    return { dt, settled: this.p >= 1 && this.since >= SETTLE_S, missing };
  }
}

const rgb = (hex: string) => {
  const v = parseInt(hex.trim().slice(1), 16) || 0;
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};
const ease = (t: number) => t * t * (3 - 2 * t);

export function bootMakingOf(): void {
  if (!document.querySelector("[data-mk-art]") || !("WebGL2RenderingContext" in window)) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches) return;
  whenIdle(window, () => void start(reduce).catch((e) => {
    console.warn("making-of particles off:", e);
    document.documentElement.dataset.gl = "off";
  }));
}

async function start(reduce: MediaQueryList): Promise<void> {
  const P = await import("../particles");
  const root = document.documentElement;
  const renderer = P.probeRenderer();
  if (renderer === null) throw new Error("no WebGL2");
  const q = P.startQuality({
    software: P.isSoftwareRenderer(renderer),
    saveData: !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData,
    cores: navigator.hardwareConcurrency || 4,
    small: Math.min(innerWidth, innerHeight) < 700,
    coarse: matchMedia("(pointer: coarse)").matches,
    memory: (navigator as { deviceMemory?: number }).deviceMemory,
    renderer,
  });
  const yours = document.querySelector<HTMLElement>("[data-mk-yours]");
  if (yours) {
    yours.querySelector("output")!.textContent = (q.size * q.size).toLocaleString("en-US");
    yours.hidden = false;
  }
  const size = Math.min(q.size, MAX_SIZE);
  const n = size * size;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100vh;height:100lvh;z-index:-1;pointer-events:none;display:block";
  root.insertBefore(canvas, document.body);
  let engine: EngineT;
  try {
    engine = new P.Engine(canvas, { size, simulate: true });
  } catch (e) {
    canvas.remove();
    throw e;
  }

  let live = true;
  // Slot 0: the faint field the dots fall back to where no diagram is wanted.
  const DUST = 0;
  const dust = new P.Writer(n);
  const r = P.mulberry(7);
  while (!dust.full) dust.put((r() - 0.5) * 26, (r() - 0.5) * 12, (r() - 0.5) * 4, r(), 0.03 + r() * r() * 0.16, P.MODE.STATIC);
  engine.setFormation(DUST, dust.finish());

  // One slot per formation, built on demand: what the reader is on first, then the rest in page order.
  const defs: FormationDef[] = [];
  const slots = new Map<FormationId, number>();
  const building = new Map<FormationId, Promise<void>>();
  const build = (id: FormationId) => {
    let b = building.get(id);
    if (!b) {
      b = P.loadFormation(id).then(({ def }) => {
        if (!live) return;
        const slot = DUST + 1 + slots.size;
        defs[slot] = def;
        engine.setFormation(slot, def.build(n, {}));
        slots.set(id, slot);
        // e2e waits on this, not on time, before scrolling to a diagram.
        root.dataset.mkBuilt = [...slots.keys()].join(" ");
      });
      building.set(id, b);
    }
    return b;
  };

  const css = getComputedStyle(root);
  const pair = [rgb(css.getPropertyValue("--c1") || "#36e0ff"), rgb(css.getPropertyValue("--c2") || "#9c6bff")] as const;
  const side = (): Side => ({ index: 0, rot: new Float32Array(I3), delta: I3, off: new Float32Array(3), scale: 1, draw: 1, c0: pair[0], c1: pair[1] });
  const a = side();
  const b = side();
  const frame: FrameInput = {
    a, b, morph: 0, time: 0, dt: 0, intro: 0,
    mouse: new Float32Array([99, 99, 0]), mouseVel: new Float32Array(3), mouseOn: 0,
    yaw: 0, pitch: 0, hot: new Float32Array([1, 0.93, 0.88]), beat: 0, dispersion: 0,
    alt: new Float32Array([1, 0.4, 0.3, 0.4, 1, 0.6, 0.4, 0.6, 1]), pulse: 0,
  };

  // Layout is measured on resize and when the page reflows, never per frame.
  const sections = sectionsIn(document);
  let docBottoms: number[] = [];
  let wants: (string | null)[] = sections.map((s) => s.want);
  let region: Region = { x: 0, y: 0, w: 1, h: 1, low: false };
  let docked = false;
  let inset = 0;
  let bandH = 0;
  let lastBottom = 0;
  const main = document.querySelector<HTMLElement>("main")!;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)";
  document.body.append(probe);
  let k = 1;
  // Docked: split each chapter into its paragraphs so the shape can change at every one.
  const blocks = () => {
    const bottoms: number[] = [];
    const ws: (string | null)[] = [];
    sections.forEach((sec, i) => {
      const top = i ? docBottoms[i - 1]! : -Infinity;
      const els = [...sec.el.querySelectorAll<HTMLElement>("[data-record] > h3, [data-record] > .prose > *")];
      const id = sec.el.querySelector<HTMLElement>("[data-record]")?.dataset.record;
      let n = 0;
      for (const el of els) {
        const bottom = el.getBoundingClientRect().bottom + scrollY;
        if (bottom <= top || bottom >= docBottoms[i]!) continue;
        bottoms.push(bottom);
        ws.push(blockWant(id, n++, sec.want));
      }
      bottoms.push(docBottoms[i]!);
      ws.push(blockWant(id, Math.max(0, n - 1), sec.want));
    });
    docBottoms = bottoms;
    wants = ws;
    // The closing section keeps the diagram before it, so the release has a model to carry up.
    const lastW = wants.length - 1;
    if (lastW > 0 && wants[lastW] === null) wants[lastW] = wants[lastW - 1]!;
  };
  const copyEls = () => {
    const tagged = document.querySelectorAll<HTMLElement>("[data-mk-copy]");
    return tagged.length ? tagged : document.querySelectorAll<HTMLElement>("[data-cold-open] > :not([data-mk-art]),[data-records],main [data-formation]:not([data-cold-open])");
  };
  const layout = () => {
    engine.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, q.maxDpr, 2));
    k = engine.worldPerPx;
    docBottoms = sections.map((s) => s.el.getBoundingClientRect().bottom + scrollY);
    wants = sections.map((s) => s.want);
    let copyRight = 0;
    for (const el of copyEls()) copyRight = Math.max(copyRight, el.getBoundingClientRect().right);
    // The page grid's right edge, so the model lines up with the header.
    let colRight = 0;
    for (const el of document.querySelectorAll<HTMLElement>("[data-cold-open],main > section")) colRight = Math.max(colRight, el.getBoundingClientRect().right);
    inset = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    region = stageRegion(innerWidth, innerHeight, copyRight, colRight || innerWidth - 48, inset);
    docked = region.low;
    const band = dockHeight(innerHeight);
    const links = document.getElementById("links-section");
    const before = links?.previousElementSibling as HTMLElement | null | undefined;
    // With a section after the records it scrolls in under the released model; else the page gets a runway.
    main.style.paddingBottom = docked && !before ? `${dockRunway(band)}px` : "";
    if (links) links.style.marginTop = docked && before ? `${dockGap(band)}px` : "";
    // The canvas is opaque: above the copy and clipped to the band, it hides the copy there and fades it in above.
    canvas.style.zIndex = docked ? "2" : "-1";
    const top = innerHeight - band - FADE;
    canvas.style.clipPath = docked ? `inset(${top}px 0 0 0)` : "";
    canvas.style.maskImage = docked ? `linear-gradient(to bottom, transparent ${top}px, #000 ${top + FADE}px)` : "";
    if (docked) {
      lastBottom = 0;
      const ends = before ? [before] : document.querySelectorAll<HTMLElement>("main > section");
      for (const el of ends) lastBottom = Math.max(lastBottom, el.getBoundingClientRect().bottom + scrollY);
      bandH = band;
      blocks();
      if (!root.dataset.mkDock) root.dataset.mkDock = "docked";
    } else {
      delete root.dataset.mkDock;
      canvas.style.transform = "";
    }
  };
  layout();
  addEventListener("resize", layout);
  const reflow = new ResizeObserver(layout);
  reflow.observe(document.body);

  // Fits a slot's shape into the fixed stage; returns its size in CSS px.
  const place = (s: Side, slot: number, pose: Pose | null) => {
    s.index = slot;
    s.off.fill(0);
    s.scale = 1;
    if (slot === DUST) return null;
    const v = defs[slot]!.view;
    s.scale = Math.min((region.w * k) / v.w, (region.h * k) / v.h, 1.25) * (pose?.zoom ?? 1);
    s.off[0] = (region.x - innerWidth / 2) * k;
    s.off[1] = (innerHeight / 2 - region.y - (pose?.drift ?? 0)) * k;
    return { w: (v.w * s.scale) / k, h: (v.h * s.scale) / k };
  };

  let tier = 0;
  document.querySelectorAll<HTMLInputElement>('input[name="mk-tier"]').forEach((el) => {
    el.addEventListener("change", () => (tier = el.value === "full" ? 1 : 0));
    if (el.checked) tier = el.value === "full" ? 1 : 0;
  });
  const idOf = (want: string | null): FormationId | null => {
    const ids = want ? ART[want] : undefined;
    return ids ? ids[ids.length > 1 ? tier : 0]! : null;
  };
  const slotOf = (want: string | null) => {
    const id = idOf(want);
    return id ? slots.get(id) : DUST;
  };

  let cur = pickSection(docBottoms.map((y) => y - scrollY), -1, innerHeight * LINE, 0);
  const first = idOf(wants[cur] ?? null);
  if (first) await build(first);
  void (async () => {
    for (const ids of Object.values(ART)) for (const id of ids) {
      await new Promise((go) => setTimeout(go, 0));
      if (live) await build(id);
    }
  })();
  const clock = new MorphClock(cur, wants[cur] ?? null, (w) => slotOf(w) ?? DUST);

  let last = performance.now();
  const stop = () => {
    live = false;
    engine.destroy();
    canvas.remove();
    reflow.disconnect();
    removeEventListener("resize", layout);
    probe.remove();
    main.style.paddingBottom = "";
    delete root.dataset.mkDock;
  };
  reduce.addEventListener("change", () => {
    if (!reduce.matches || !live) return;
    stop();
    delete root.dataset.gl;
  });

  const tick = (now: number) => {
    if (!live) return;
    const wall = Math.max(0, (now - last) / 1000);
    last = now;
    cur = pickSection(docBottoms.map((y) => y - scrollY), cur, innerHeight * LINE, innerHeight * BAND);
    if (docked) {
      const off = dockOffset(scrollY, lastBottom, innerHeight, bandH);
      canvas.style.transform = off > 0 ? `translate3d(0,${-off}px,0)` : "";
      const state = off > 0 ? "released" : "docked";
      if (root.dataset.mkDock !== state) root.dataset.mkDock = state;
    }
    const s = clock.step(wall, cur, (i) => wants[i] ?? null, slotOf);
    if (s.missing !== undefined) void build(idOf(s.missing)!);
    const { from, to } = clock;
    const pose = docked ? scrollPose(scrollY) : null;
    if (pose) {
      rotYX(pose.yaw, pose.pitch, a.rot);
      b.rot.set(a.rot);
    } else {
      a.rot.set(I3);
      b.rot.set(I3);
    }
    place(a, from.slot, pose);
    const box = place(b, to.slot, pose);
    // e2e reads where the model is drawn.
    if (box) root.dataset.mkStage = `${Math.round(region.x - box.w / 2)},${Math.round(region.y - box.h / 2)},${Math.round(box.w)},${Math.round(box.h)}`;
    root.dataset.mkActive = to.key ?? "none";
    root.dataset.mkMorph = s.settled ? "settled" : "forming";
    frame.morph = ease(clock.p);
    frame.time = clock.t;
    frame.dt = s.dt;
    frame.intro = Math.min(1, clock.t / FORM_S);
    try {
      engine.frame(frame);
    } catch {
      stop();
      root.dataset.gl = "off";
      return;
    }
    if (root.dataset.gl !== "on") root.dataset.gl = "on";
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
