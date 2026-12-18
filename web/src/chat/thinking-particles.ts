import type { Engine, FrameInput, Side } from "../particles/engine";
import type { Formation } from "../particles/types";
import type { ThinkingScene } from "../particles/formations/thinking";
import { probeRenderer } from "../particles/gl";
import { textThinking, type Thinking } from "./thinking";
import type { ChatEvent } from "./types";

const SIZE = 192;
const IDENTITY3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const PAIRS = ["#ff7a59", "#8a6bff"];
const MAX_DT = 50;

let capable: boolean | undefined;
/** WebGL2 present and motion allowed; probed once, since each probe makes a context. */
export function canParticle(): boolean {
  if (capable === undefined) {
    try {
      capable = !matchMedia("(prefers-reduced-motion: reduce)").matches && probeRenderer() !== null;
    } catch {
      capable = false;
    }
  }
  return capable;
}

const rgb = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};

interface Stage {
  canvas: HTMLCanvasElement;
  engine: Engine;
  form: Formation;
  a: Side;
  b: Side;
  frame: FrameInput;
}

// One engine for the page's lifetime: a WebGL context per turn would run into the browser's cap.
let stage: Promise<Stage> | undefined;
function getStage(): Promise<Stage> {
  stage ??= import("../particles/engine").then(({ Engine }) => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.dataset.thinking = "";
    const engine = new Engine(canvas, { size: SIZE, simulate: true, preserve: true });
    engine.setFraction(1);
    const side = (): Side => ({
      index: 0, rot: new Float32Array(IDENTITY3), delta: IDENTITY3, off: new Float32Array(3), scale: 1, draw: 1,
      c0: rgb(PAIRS[0]!), c1: rgb(PAIRS[1]!),
    });
    const a = side();
    const b = side();
    const n = SIZE * SIZE;
    const frame: FrameInput = {
      a, b, morph: 0, time: 0, dt: 0, intro: 1, mouse: new Float32Array([99, 99, 0]), mouseVel: new Float32Array(3), mouseOn: 0,
      dim: 0, yaw: 0, pitch: 0, hot: new Float32Array([1, 0.93, 0.88]), beat: 0, dispersion: 0,
      alt: new Float32Array([1, 0.4, 0.3, 0.4, 1, 0.6, 0.4, 0.6, 1]), pulse: 0.5, snap: true,
    };
    return { canvas, engine, form: { pos: new Float32Array(n * 4), aux: new Float32Array(n * 4) }, a, b, frame };
  });
  stage.catch(() => (stage = undefined));
  return stage;
}

const heightFor = (w: number) => Math.round(Math.min(480, Math.max(400, w * 0.8)));

let run: { host: HTMLElement; ev: { e: ChatEvent; at: number }[]; stopped: boolean; end?: () => void; fallback?: Thinking } | null = null;

export const particleThinking: Thinking = {
  start(host) {
    run?.end?.();
    const label = host.dataset.label ?? "";
    host.textContent = "";
    if (!("chatBg" in host.dataset)) {
      const hidden = document.createElement("span");
      hidden.className = "visually-hidden";
      hidden.textContent = label;
      host.append(hidden);
    }
    const r = (run = { host, ev: [], stopped: false });
    void play(r, label);
  },
  onEvent(e) {
    if (!run || run.fallback) return run?.fallback?.onEvent(e);
    run.ev.push({ e, at: performance.now() });
  },
  stop() {
    if (!run) return;
    if (run.fallback) run.fallback.stop();
    run.stopped = true;
  },
};

async function play(r: NonNullable<typeof run>, label: string): Promise<void> {
  const t0 = performance.now();
  let st: Stage;
  let Scene: typeof ThinkingScene;
  try {
    [st, { ThinkingScene: Scene }] = await Promise.all([getStage(), import("../particles/formations/thinking")]);
  } catch {
    if (run !== r) return;
    r.host.textContent = "";
    r.fallback = textThinking;
    textThinking.start(r.host);
    r.host.dataset.label = label;
    for (const x of r.ev) textThinking.onEvent(x.e);
    if (r.stopped) textThinking.stop();
    return;
  }
  if (run !== r) return;
  const { host } = r;
  const full = "chatBg" in host.dataset;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { canvas, engine, form, a, b, frame } = st;
  const scene = new Scene(SIZE * SIZE, (Math.random() * 4294967296) >>> 0, full);
  let W = 0;
  let H = 0;
  const layout = () => {
    W = Math.max(200, host.clientWidth);
    H = full ? Math.max(200, host.clientHeight) : heightFor(W);
    canvas.style.cssText = `display:block;width:100%;height:${full ? "100%" : `${H}px`}`;
    if (!full) host.style.height = `${H}px`;
    engine.resize(W, H, dpr);
    a.scale = b.scale = engine.viewH / H;
    // The grid's own gain assumes a full screen; match what the spike showed at ~0.75.
    frame.gain = 0.75 / Math.min(0.75, 0.05 / ((SIZE * SIZE) / (W * H)));
    scene.layout(W, H, dpr);
  };
  if (!full) host.style.overflow = "hidden";
  host.append(canvas);
  layout();
  const ro = new ResizeObserver(() => (host.clientWidth !== W || (full && host.clientHeight !== H)) && layout());
  ro.observe(host);

  // Events that came in while the engine loaded keep their spacing.
  let fed = 0;
  const feed = (upTo: number) => {
    while (fed < r.ev.length && r.ev[fed]!.at - t0 <= upTo) {
      scene.T = Math.max(scene.T, r.ev[fed]!.at - t0);
      scene.push(r.ev[fed++]!.e);
    }
  };
  let last = performance.now();
  let raf = 0;
  let closed = false;
  const end = () => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    canvas.remove();
    host.style.height = host.style.overflow = "";
    host.textContent = "";
    if (run === r) run = null;
  };
  r.end = end;
  const tick = (now: number) => {
    const dt = Math.min(now - last, MAX_DT);
    last = now;
    scene.step(dt);
    feed(Infinity);
    if (r.stopped) scene.close();
    scene.write(form.pos);
    engine.setFormation(0, form);
    frame.time += dt / 1000;
    frame.dt = dt / 1000;
    engine.frame(frame);
    canvas.dataset.phase = scene.phase;
    canvas.dataset.orb = scene.orbKind;
    canvas.dataset.notes = String(scene.sources.length);
    canvas.dataset.last = String(Math.round(scene.lastSourceAt));
    canvas.dataset.t = String(Math.round(scene.T));
    if (!full && scene.exit > 0) host.style.height = `${Math.round(H * (1 - scene.exit))}px`;
    if (scene.gone) return end();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
