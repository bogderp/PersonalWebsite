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
// Springs still travel after the clock ends; labels wait for them.
const SETTLE_S = 0.5;
// A section must hold the line this long before it retargets, so a fling skips what it passes.
const DWELL_S = 0.15;
const LINE = 0.4;
const BAND = 0.06;
// The page needs far fewer dots than the city; 320² keeps a phone's build under a frame budget.
const MAX_SIZE = 320;
// Same as the home page (director.ts): phones dim the model that sits behind the copy.
const MOBILE_DIM = 0.55;

export interface Section {
  el: HTMLElement;
  /** Diagram key this section shows; null lets the dots fall back to the faint field. */
  want: string | null;
}

/**
 * Reading-order sections and the diagram each wants. `data-mk-want` on any element wins; without it a
 * diagram block wants its own `data-mk-art`, records inherit the last one above them, other sections none.
 */
export function sectionsIn(root: ParentNode): Section[] {
  const tagged = [...root.querySelectorAll<HTMLElement>("[data-mk-want]")];
  if (tagged.length) return tagged.map((el) => ({ el, want: el.dataset.mkWant || null }));
  const els = [...root.querySelectorAll<HTMLElement>("[data-cold-open],[data-layer],[data-record],main > section")];
  const leaves = els.filter((el) => !els.some((o) => o !== el && el.contains(o)));
  let last: string | null = null;
  return leaves.map((el) => {
    const art = (el.matches("[data-mk-art]") ? el : el.querySelector<HTMLElement>("[data-mk-art]"))?.dataset.mkArt;
    if (art) last = art;
    else if (!el.matches("[data-record]")) last = null;
    return { el, want: art ?? last };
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
  /** Phone pattern: the model sits low behind the copy, dimmed, without labels. */
  low: boolean;
}

/**
 * Where the fixed model sits. Wide screens: the column right of the copy. Narrower: the home page's phone
 * region (director.ts placeBeats), since single-column text leaves no column to scroll around.
 */
export function stageRegion(vw: number, vh: number, copyRight: number, colRight: number): Region {
  const left = Math.max(copyRight + 48, vw * 0.4);
  const w = colRight - left;
  if (vw >= 1024 && w >= 320) return { x: left + w / 2, y: vh / 2 + 16, w, h: vh - 152, low: false };
  return { x: vw / 2, y: vh * 0.68, w: vw - 44, h: vh * 0.5, low: true };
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

  // In-flow boxes keep their space (the free column on desktop) but hand their labels to the fixed stage.
  const boxes = new Map<string, HTMLElement>();
  for (const el of document.querySelectorAll<HTMLElement>("[data-mk-art]")) {
    const key = el.dataset.mkArt!;
    if (!ART[key] || boxes.has(key)) continue;
    boxes.set(key, el);
    el.style.visibility = "hidden";
  }
  const overlay = document.createElement("div");
  overlay.dataset.mkStage = "";
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;opacity:0;transition:opacity .45s;z-index:1";
  document.body.append(overlay);
  let overlayKey: string | null = null;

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
      });
      building.set(id, b);
    }
    return b;
  };

  const css = getComputedStyle(root);
  const pair = [rgb(css.getPropertyValue("--c1") || "#36e0ff"), rgb(css.getPropertyValue("--c2") || "#9c6bff")] as const;
  const dim = pair.map((c) => c.map((v) => v * MOBILE_DIM)) as unknown as typeof pair;
  const side = (): Side => ({ index: 0, rot: I3, delta: I3, off: new Float32Array(3), scale: 1, draw: 1, c0: pair[0], c1: pair[1] });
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
  let region: Region = { x: 0, y: 0, w: 1, h: 1, low: false };
  let k = 1;
  const copyEls = () => {
    const tagged = document.querySelectorAll<HTMLElement>("[data-mk-copy]");
    return tagged.length ? tagged : document.querySelectorAll<HTMLElement>("[data-cold-open] > :not([data-mk-art]),[data-layer] > :not([data-mk-art]),[data-record]");
  };
  const layout = () => {
    engine.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, q.maxDpr, 2));
    k = engine.worldPerPx;
    docBottoms = sections.map((s) => s.el.getBoundingClientRect().bottom + scrollY);
    let copyRight = 0;
    for (const el of copyEls()) copyRight = Math.max(copyRight, el.getBoundingClientRect().right);
    let colRight = 0;
    for (const el of boxes.values()) colRight = Math.max(colRight, el.getBoundingClientRect().right);
    region = stageRegion(innerWidth, innerHeight, copyRight, colRight || innerWidth - 48);
    a.c0 = b.c0 = (region.low ? dim : pair)[0];
    a.c1 = b.c1 = (region.low ? dim : pair)[1];
    overlayKey = null;
  };
  layout();
  addEventListener("resize", layout);
  const reflow = new ResizeObserver(layout);
  reflow.observe(document.body);

  // Fits a slot's shape into the fixed stage; returns its box in CSS px for the labels.
  const place = (s: Side, slot: number) => {
    s.index = slot;
    s.off.fill(0);
    s.scale = 1;
    if (slot === DUST) return null;
    const v = defs[slot]!.view;
    s.scale = Math.min((region.w * k) / v.w, (region.h * k) / v.h, 1.25);
    s.off[0] = (region.x - innerWidth / 2) * k;
    s.off[1] = (innerHeight / 2 - region.y) * k;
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
  // `held` is the section under the line; it becomes `want` once it has stayed DWELL_S.
  let held = cur;
  let heldFor = DWELL_S;
  let want = sections[cur]?.want ?? null;
  const first = idOf(want);
  if (first) await build(first);
  void (async () => {
    for (const ids of Object.values(ART)) for (const id of ids) {
      await new Promise((go) => setTimeout(go, 0));
      if (live) await build(id);
    }
  })();
  let from = { slot: slotOf(want) ?? DUST, key: want };
  let to = from;
  let p = 1;
  let since = SETTLE_S;

  let t = 0;
  let last = performance.now();
  const stop = () => {
    live = false;
    engine.destroy();
    canvas.remove();
    overlay.remove();
    reflow.disconnect();
    removeEventListener("resize", layout);
    for (const el of boxes.values()) el.style.visibility = "";
  };
  reduce.addEventListener("change", () => {
    if (!reduce.matches || !live) return;
    stop();
    delete root.dataset.gl;
  });

  const tick = (now: number) => {
    if (!live) return;
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    t += dt;
    const line = innerHeight * LINE;
    const at = pickSection(docBottoms.map((y) => y - scrollY), cur, line, innerHeight * BAND);
    cur = at;
    if (at !== held) [held, heldFor] = [at, 0];
    heldFor += dt;
    if (heldFor >= DWELL_S) want = sections[held]?.want ?? null;
    const slot = slotOf(want);
    if (slot === undefined) void build(idOf(want)!);
    else if (slot !== to.slot) {
      if (slot === from.slot && p < 1) {
        // Back to where it came from: run the same morph in reverse rather than start a new one.
        [from, to, p] = [to, from, 1 - p];
      } else {
        // Mid-morph, the half it is nearer becomes the start; the springs carry the dots on without a jump.
        if (p >= 0.5) [from, p] = [to, 0];
        to = { slot, key: want };
      }
      since = 0;
    }
    p = Math.min(1, p + dt / MORPH_S);
    if (p >= 1) since += dt;
    const settled = p >= 1 && since >= SETTLE_S;
    place(a, from.slot);
    const box = place(b, to.slot);
    if (to.key !== overlayKey) {
      overlayKey = to.key;
      overlay.replaceChildren();
      const ul = to.key && !region.low ? boxes.get(to.key)?.querySelector("ul") : null;
      if (ul) overlay.append(ul.cloneNode(true));
    }
    if (box) {
      overlay.style.width = `${box.w}px`;
      overlay.style.height = `${box.h}px`;
      overlay.style.transform = `translate(${region.x - box.w / 2}px,${region.y - box.h / 2}px)`;
    }
    overlay.style.opacity = settled && box && overlay.childElementCount ? "1" : "0";
    root.dataset.mkActive = to.key ?? "none";
    root.dataset.mkMorph = settled ? "settled" : "forming";
    frame.morph = ease(p);
    frame.time = t;
    frame.dt = dt;
    frame.intro = Math.min(1, t / FORM_S);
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
