// /making-of's light particle profile: one main-thread engine, three shapes, morphs driven by scroll.
// No director, no worker, no quality ladder; every word stays in the HTML beside the canvas.
import type { Engine as EngineT, FormationDef, FrameInput, Side } from "../particles";
import { whenIdle } from "./boot";

const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const FORM_S = 2.6;
const TIER_S = 1.4;
// The page needs far fewer dots than the city; 320² keeps a phone's build under a frame budget.
const MAX_SIZE = 320;

const rgb = (hex: string) => {
  const v = parseInt(hex.trim().slice(1), 16) || 0;
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);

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
  const fork = document.querySelector<HTMLElement>('[data-mk-art="fork"]');
  const stage = document.querySelector<HTMLElement>('[data-mk-art="budget"]');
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

  const ids = ["fork", "dot-budget", "dot-budget-full"] as const;
  const defs: FormationDef[] = [];
  for (const [slot, id] of ids.entries()) {
    const { def } = await P.loadFormation(id);
    defs[slot] = def;
    engine.setFormation(slot, def.build(n, {}));
  }
  // Slot 3: the scatter between shapes, a wide faint field the records read over.
  const dust = new P.Writer(n);
  const r = P.mulberry(7);
  while (!dust.full) dust.put((r() - 0.5) * 26, (r() - 0.5) * 12, (r() - 0.5) * 4, r(), 0.03 + r() * r() * 0.16, P.MODE.STATIC);
  engine.setFormation(3, dust.finish());
  const DUST = 3;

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
  let tierT = 0;
  document.querySelectorAll<HTMLInputElement>('input[name="mk-tier"]').forEach((el) => {
    el.addEventListener("change", () => (tier = el.value === "full" ? 1 : 0));
    if (el.checked) tier = tierT = el.value === "full" ? 1 : 0;
  });

  let t = 0;
  let last = performance.now();
  let live = true;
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
    tierT += Math.sign(tier - tierT) * Math.min(Math.abs(tier - tierT), dt / TIER_S);
    const vh = innerHeight;
    const hero = fork?.getBoundingClientRect();
    // Scatter as the fork's box leaves the top; form the diagram as its stage nears the middle.
    const out = hero ? clamp01(-hero.top / Math.max(1, hero.height * 0.9)) : 1;
    const st = stage?.getBoundingClientRect();
    const near = st ? ease(clamp01((1 - Math.abs(st.top + st.height / 2 - vh / 2) / (vh * 0.75)) * 1.35)) : 0;
    const budget = tierT < 0.5 ? 1 : 2;
    if (out < 1) {
      place(a, 0, fork);
      place(b, DUST, null);
      frame.morph = ease(out);
    } else if (near >= 0.999) {
      place(a, 1, stage);
      place(b, 2, stage);
      frame.morph = ease(tierT);
    } else {
      place(a, DUST, null);
      place(b, budget, stage);
      frame.morph = near;
    }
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
