// /making-of's light particle profile: one main-thread engine, one diagram per layer; scroll picks it, the clock morphs.
// No director, no worker, no quality ladder; every word stays in the HTML beside the canvas.
import type { Engine as EngineT, FormationDef, FormationId, FrameInput, Side } from "../particles";
import { whenIdle } from "./boot";

// A page box (`data-mk-art`) and the shapes it shows; the dot budget's two tiers morph on its toggle.
const ART: Record<string, FormationId[]> = {
  fork: ["fork"],
  budget: ["dot-budget", "dot-budget-full"],
  city: ["city"],
  sky: ["sky"],
  ship: ["ship"],
  fleet: ["fleet"],
};
interface Station {
  el: HTMLElement;
  ids: FormationId[];
  slots: number[];
}

const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const FORM_S = 2.6;
// Scroll picks the target; the morph to it then plays on the clock, so a model never rests half-formed.
const MORPH_S = 1;
const LINE = 0.4;
const BAND = 0.08;
// The page needs far fewer dots than the city; 320² keeps a phone's build under a frame budget.
const MAX_SIZE = 320;

const rgb = (hex: string) => {
  const v = parseInt(hex.trim().slice(1), 16) || 0;
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Which section owns the viewport: the last one whose top has crossed `line`. A change needs the boundary
 * `band` px past the line, so small scrolls near it never flip the diagram; a fast scroll jumps straight on.
 */
export function pickActive(tops: number[], cur: number, line: number, band: number): number {
  let raw = 0;
  tops.forEach((t, i) => t <= line && (raw = i));
  if (raw > cur) return tops[raw]! <= line - band ? raw : cur;
  if (raw < cur) return tops[cur]! >= line + band ? raw : cur;
  return cur;
}

export function bootMakingOf(): void {
  const arts = document.querySelectorAll("[data-mk-art]");
  if (!arts.length || !("WebGL2RenderingContext" in window)) return;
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
  // Slot 0: the scatter between shapes, a wide faint field the records read over.
  const DUST = 0;
  const dust = new P.Writer(n);
  const r = P.mulberry(7);
  while (!dust.full) dust.put((r() - 0.5) * 26, (r() - 0.5) * 12, (r() - 0.5) * 4, r(), 0.03 + r() * r() * 0.16, P.MODE.STATIC);
  engine.setFormation(DUST, dust.finish());

  // Every diagram on the page in reading order; the first one is built before the canvas shows.
  const defs: FormationDef[] = [];
  const stations: Station[] = [...document.querySelectorAll<HTMLElement>("[data-mk-art]")]
    .filter((el) => ART[el.dataset.mkArt!])
    .map((el) => ({ el, ids: ART[el.dataset.mkArt!]!, slots: [] }));
  const build = async (st: Station) => {
    for (const id of st.ids) {
      const { def } = await P.loadFormation(id);
      const slot = Math.max(DUST + 1, defs.length);
      defs[slot] = def;
      engine.setFormation(slot, def.build(n, {}));
      st.slots.push(slot);
    }
  };
  if (stations[0]) await build(stations[0]);
  void (async () => {
    for (const st of stations.slice(1)) {
      await new Promise((go) => setTimeout(go, 0));
      if (live) await build(st);
    }
  })();

  const css = getComputedStyle(root);
  const pair = [rgb(css.getPropertyValue("--c1") || "#36e0ff"), rgb(css.getPropertyValue("--c2") || "#9c6bff")] as const;
  const side = (): Side => ({ index: 0, rot: I3, delta: I3, off: new Float32Array(3), scale: 1, draw: 1, c0: pair[0], c1: pair[1] });
  const a = side();
  const b = side();
  const frame: FrameInput = {
    a, b, morph: 0, time: 0, dt: 0, intro: 0,
    mouse: new Float32Array([99, 99, 0]), mouseVel: new Float32Array(3), mouseOn: 0,
    yaw: 0, pitch: 0, hot: new Float32Array([1, 0.93, 0.88]), beat: 0, dispersion: 0,
    alt: new Float32Array([1, 0.4, 0.3, 0.4, 1, 0.6, 0.4, 0.6, 1]), pulse: 0,
  };

  let k = 1;
  const layout = () => {
    engine.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, q.maxDpr, 2));
    k = engine.worldPerPx;
  };
  layout();
  addEventListener("resize", layout);

  // Fits a slot's shape into an element's box, tracking it as the page scrolls.
  const place = (s: Side, slot: number, el: HTMLElement | null) => {
    s.index = slot;
    if (slot === DUST || !el) {
      s.off.fill(0);
      s.scale = 1;
      return;
    }
    const box = el.getBoundingClientRect();
    const v = defs[slot]!.view;
    s.scale = Math.min((box.width * k) / v.w, (box.height * k) / v.h);
    s.off[0] = (box.x + box.width / 2 - innerWidth / 2) * k;
    s.off[1] = (innerHeight / 2 - (box.y + box.height / 2)) * k;
  };

  let tier = 0;
  document.querySelectorAll<HTMLInputElement>('input[name="mk-tier"]').forEach((el) => {
    el.addEventListener("change", () => (tier = el.value === "full" ? 1 : 0));
    if (el.checked) tier = el.value === "full" ? 1 : 0;
  });
  // A section runs from its own block's top; the cold open's from the page header.
  const sectionOf = (st: Station) => st.el.closest<HTMLElement>("[data-layer],[data-cold-open]") ?? st.el;
  const slotOf = (st: Station) => st.slots[st.slots.length > 1 ? tier : 0]!;
  let cur = 0;
  let from = { slot: DUST, el: null as HTMLElement | null };
  let to = from;
  let p = 1;
  if (stations[0]) from = to = { slot: slotOf(stations[0]), el: stations[0].el };

  let t = 0;
  let last = performance.now();
  reduce.addEventListener("change", () => {
    if (!reduce.matches) return;
    live = false;
    engine.destroy();
    canvas.remove();
    delete root.dataset.gl;
  });

  const tick = (now: number) => {
    if (!live) return;
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    t += dt;
    // Built stations are a prefix: they load in reading order.
    const ready = stations.filter((st) => st.slots.length === st.ids.length);
    if (ready.length) {
      const vh = innerHeight;
      cur = pickActive(ready.map((st) => sectionOf(st).getBoundingClientRect().top), Math.min(cur, ready.length - 1), vh * LINE, vh * BAND);
      const st = ready[cur]!;
      const slot = slotOf(st);
      if (slot !== to.slot) {
        // A new target while one is still forming retargets in flight rather than queueing every section passed.
        if (p >= 1) [from, p] = [to, 0];
        to = { slot, el: st.el };
      }
      p = Math.min(1, p + dt / MORPH_S);
      root.dataset.mkActive = st.el.dataset.mkArt;
      root.dataset.mkMorph = p >= 1 ? "settled" : "forming";
    }
    place(a, from.slot, from.el);
    place(b, to.slot, to.el);
    frame.morph = ease(p);
    frame.time = t;
    frame.dt = dt;
    frame.intro = Math.min(1, t / FORM_S);
    try {
      engine.frame(frame);
    } catch {
      live = false;
      canvas.remove();
      root.dataset.gl = "off";
      return;
    }
    if (root.dataset.gl !== "on") root.dataset.gl = "on";
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
