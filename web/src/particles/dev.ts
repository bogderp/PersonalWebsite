// Dev page driver (/dev/particles, built only with DEV_PAGES=1): renders one formation with the real
// engine. Params: f, camera, theme, dispersion, focus, size, still=1, clock=fixed, full=1, hover=x,y (world).
import { Engine, type FrameInput, type Side } from "./engine";
import { placeholder } from "./formations/placeholder";
import { isSoftwareRenderer, probeRenderer } from "./gl";
import { FORMATION_IDS, type FormationId } from "./ids";
import { createInput, dragStep, type DragState } from "./input";
import { loadFormation } from "./registry";
import { viewFor } from "./scroll";
import { LEVELS, startQuality } from "./quality";
import type { BuildCtx, Formation, FormationDef, Theme } from "./types";
import { gauss, mulberry } from "./rand";
import { MODE, Writer } from "./writer";
import { fountainU } from "./modes/fountain";

// 4 s simulated at the fixed step: long enough for morphs and the intro to settle for posters.
const STILL_FRAMES = 480;
const FIXED_DT = 1 / 120;
const IDENTITY3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const DISPERSIONS = ["flow", "ripple", "scatter", "orbit"] as const;
const PAIRS: Record<Theme, string[]> = { dark: ["#ff7a59", "#8a6bff"], light: ["#c2410c", "#4c2fb8"] };
const ALT = new Float32Array([1, 0.4, 0.3, 0.4, 1, 0.6, 0.4, 0.6, 1]);

const rgb = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};

// Rx(pitch) * Rz(tilt) * Rx(sway) * Ry(spin), column-major, as in the spike.
function writeMat3(o: Float32Array, spin: number, tilt: number, sway: number, pitch: number) {
  const cy = Math.cos(spin), sy = Math.sin(spin);
  const cz = Math.cos(tilt), sz = Math.sin(tilt);
  const cx = Math.cos(sway), sx = Math.sin(sway);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const a00 = cy, a01 = 0, a02 = sy;
  const a10 = sx * sy, a11 = cx, a12 = -sx * cy;
  const a20 = -cx * sy, a21 = sx, a22 = cx * cy;
  const b00 = cz * a00 - sz * a10, b01 = cz * a01 - sz * a11, b02 = cz * a02 - sz * a12;
  const b10 = sz * a00 + cz * a10, b11 = sz * a01 + cz * a11, b12 = sz * a02 + cz * a12;
  o[0] = b00; o[3] = b01; o[6] = b02;
  o[1] = cp * b10 - sp * a20; o[4] = cp * b11 - sp * a21; o[7] = cp * b12 - sp * a22;
  o[2] = sp * b10 + cp * a20; o[5] = sp * b11 + cp * a21; o[8] = sp * b12 + cp * a22;
}

// One cell per mode (5 x 3 grid), each with a plausible parameterisation of its aux fields.
const modes: FormationDef = {
  view: { w: 12, h: 7, spin: 0, tilt: 0, pitch: 0, drag: false, swing: 0 },
  cameras: {
    plain: { yaw: 0, pitch: 0, zoom: 1, pan: [0, 0, 0] },
    dimmed: { yaw: 0, pitch: 0, zoom: 1, pan: [0, 0, 0], dim: 0.6 },
  },
  build(n, ctx) {
    const r = mulberry(ctx.seed ?? 1);
    const w = new Writer(n);
    const per = Math.floor(n / 13);
    const jit = () => (r() * 2 - 1) * 0.45;
    for (let m = 0; m < 13; m++) {
      const cx = ((m % 5) - 2) * 2.3;
      const cy = (1 - Math.floor(m / 5)) * 2.2;
      const count = m === 12 ? n - per * 12 : per;
      for (let k = 0; k < count; k++) {
        const u = r();
        const hue = r();
        const b = 0.4 + r() * 0.5;
        const px = cx + jit() * 2;
        const py = cy + jit() * 2;
        switch (m) {
          case MODE.STATIC: {
            const g = [gauss(r), gauss(r), gauss(r)].map((v) => v * 0.35) as [number, number, number];
            w.put(cx + g[0], cy + g[1], g[2], hue, b, m);
            break;
          }
          case MODE.FLOW:
            w.put(cx - 0.9, cy + jit(), 0, hue, b, m, u, cx + 0.9, cy + jit(), 0);
            break;
          case MODE.DRAW:
            w.put(cx - 0.9, cy - 0.5, 0, hue, b, m, u, cx + 0.9, cy + 0.5, 0);
            break;
          case MODE.TILE:
            w.put(px, py, 0, hue, b, m, u, cx, cy, 0);
            break;
          case MODE.CURVE:
            w.put(cx - 0.9, cy - 0.5, 0, hue, b, m, u, cx + 0.9, cy + 0.5, 0);
            break;
          case MODE.ORBIT: {
            const a = r() * 6.2832;
            w.put(cx + Math.cos(a) * 0.8, cy, Math.sin(a) * 0.8, hue, b, m, u, cx, cy, 0);
            break;
          }
          case MODE.SHIMMER:
            w.put(px, py, 0, hue, b, m, u);
            break;
          case MODE.TRAVEL:
            w.put(cx - 0.9, cy + jit(), 0, (k % 3) / 3 + 0.05, b, m, u, cx + 0.9, cy + jit(), 0);
            break;
          case MODE.SEQUENCE:
            w.put(cx - 0.95 + 1.9 * u, cy + 0.4 * Math.sin(u * 6.28), 0, hue, 0.5, m, u);
            break;
          case MODE.FALL:
            w.put(px, cy + 0.9, 0, hue, b, m, u, 0, 1.8, 0);
            break;
          case MODE.PULSE: {
            const bar = Math.floor(r() * 12);
            const bx = cx - 0.9 + bar * 0.16;
            w.put(bx, cy - 0.9 + r() * 1.8, 0, hue, b, m, (bar * 2 + 0.5) / 24, bx, cy - 0.9, 0);
            break;
          }
          case MODE.FOUNTAIN:
            w.put(cx, cy - 0.9, 0, hue, b, m, fountainU(1, u).u, gauss(r) * 0.3, 3.2 + r() * 0.8, gauss(r) * 0.3);
            break;
          default:
            w.put(cx - 0.8, cy - 0.5, 0, hue, b, m, u, 1.4 * r(), 1.2 * gauss(r), 0.5 * gauss(r));
        }
      }
    }
    return w.finish();
  },
};

const KNOWN = ["modes", ...FORMATION_IDS];

/** Build context for a def, fetching the `.bin` it declares so data-backed formations render. */
export async function devCtx(def: FormationDef, focus: number | undefined, get: typeof fetch = fetch): Promise<BuildCtx> {
  const ctx: BuildCtx = focus ? { focus } : {};
  if (def.data) {
    const res = await get(def.data);
    if (!res.ok) throw new Error(`Formation data ${def.data} failed to load (${res.status})`);
    ctx.data = await res.arrayBuffer();
  }
  return ctx;
}

export async function start(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const root = document.documentElement;
  const canvas = document.querySelector<HTMLCanvasElement>("#particles")!;
  const media = matchMedia("(prefers-color-scheme: light)");
  const forced = q.get("theme");
  const pick = (): Theme => (forced === "light" || forced === "dark" ? forced : media.matches ? "light" : "dark");
  let theme = pick();
  canvas.dataset.theme = theme;
  root.dataset.theme = theme;

  const renderer = probeRenderer();
  if (renderer === null) {
    root.dataset.gl = "off";
    return;
  }
  const software = isSoftwareRenderer(renderer);
  const conn = (navigator as { connection?: { saveData?: boolean } }).connection;
  const quality = startQuality({
    software,
    saveData: !!conn?.saveData,
    cores: navigator.hardwareConcurrency || 4,
    small: Math.min(innerWidth, innerHeight) < 700,
    coarse: matchMedia("(pointer: coarse)").matches,
  });
  const size = q.get("size") === "192" ? 192 : q.get("size") === "320" ? 320 : quality.size;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let engine: Engine;
  try {
    engine = new Engine(canvas, { size, simulate: !reduced, theme, preserve: true });
  } catch {
    root.dataset.gl = "off";
    return;
  }
  root.dataset.gl = "on";
  media.addEventListener("change", () => {
    if (forced) return;
    theme = pick();
    canvas.dataset.theme = theme;
    engine.setTheme(theme);
  });
  const level = quality.level;
  // full=1 ignores the capture machine's GPU tier so posters always show every particle.
  const L = q.get("full") === "1" ? { dpr: 1, frac: 1 } : LEVELS[level]!;
  engine.setFraction(L.frac);
  canvas.dataset.sim = engine.simulated ? "gpu" : "static";
  canvas.dataset.level = String(level);
  canvas.dataset.renderer = software ? "software" : "hardware";

  const id = q.get("f") ?? "placeholder";
  const known = KNOWN.includes(id);
  const loaded = id === "modes" ? { def: modes, fallback: false } : known ? await loadFormation(id as FormationId) : { def: placeholder, fallback: true };
  const def = loaded.def;
  const focus = Number(q.get("focus")) || undefined;
  canvas.dataset.formation = known ? id : "placeholder";
  if (known && loaded.fallback && id !== "placeholder") canvas.dataset.fallback = "1";
  if (!known) {
    const msg = `Unknown formation "${id}"; showing placeholder. Known: ${KNOWN.join(", ")}`;
    console.warn(msg);
    canvas.dataset.unknownFormation = id;
    const note = document.createElement("p");
    note.id = "dev-notice";
    note.role = "alert";
    note.textContent = msg;
    note.style.cssText = "position:fixed;top:0;left:0;margin:0;padding:6px 10px;background:#b00020;color:#fff;font:12px monospace;z-index:9";
    document.body.append(note);
  }
  if (focus) canvas.dataset.focus = String(focus);
  const cam = def.cameras?.[q.get("camera") ?? ""];
  if (cam) canvas.dataset.camera = q.get("camera")!;
  await document.fonts.ready;
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() || "sans-serif";
  const form: Formation = def.build(size * size, { ...(await devCtx(def, focus)), font });
  engine.setFormation(0, form);
  const dispersion = Math.max(0, DISPERSIONS.indexOf((q.get("dispersion") ?? "flow") as (typeof DISPERSIONS)[number])) as 0 | 1 | 2 | 3;

  const dpr = Math.min(devicePixelRatio, quality.maxDpr, L.dpr);
  let scale = 1;
  const layout = () => {
    engine.resize(innerWidth, innerHeight, dpr);
    const v = viewFor(def, innerWidth < innerHeight);
    const fitW = (0.85 * engine.viewH * engine.aspect) / v.w;
    const fitH = (0.85 * engine.viewH) / v.h;
    scale = Math.min(fitW, fitH) * (cam?.zoom ?? 1);
  };
  layout();
  addEventListener("resize", layout);

  const pairs = { dark: PAIRS.dark.map(rgb), light: PAIRS.light.map(rgb) } as Record<Theme, [Float32Array, Float32Array]>;
  const side = (): Side => ({
    index: 0,
    rot: new Float32Array(9),
    delta: IDENTITY3,
    off: new Float32Array(cam?.pan ?? [0, 0, 0]),
    scale: 1,
    draw: 1,
    c0: new Float32Array(3),
    c1: new Float32Array(3),
  });
  const a = side();
  const b = side();
  const prev = new Float32Array(9);
  const delta = new Float32Array(9);
  const frame: FrameInput = {
    a,
    b,
    morph: 0,
    time: 0,
    dt: 0,
    intro: 0,
    mouse: new Float32Array([99, 99, 0]),
    mouseVel: new Float32Array(3),
    mouseOn: 0,
    dim: cam?.dim ?? 0,
    yaw: cam?.yaw ?? 0,
    pitch: cam?.pitch ?? 0,
    hot: new Float32Array([1, 0.93, 0.88]),
    beat: 0,
    dispersion,
    alt: def.alt?.(theme) ?? ALT,
    pulse: 0,
  };
  const hover = (q.get("hover") ?? "").split(",").map(Number);
  if (hover.length === 2 && hover.every(Number.isFinite)) {
    frame.mouse[0] = hover[0]!;
    frame.mouse[1] = hover[1]!;
    frame.mouseOn = 1;
  }
  let drag: DragState = { yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 };
  const input = createInput({ signal: new AbortController().signal, canDrag: () => def.view.drag, inRegion: () => true });
  canvas.dataset.yaw = "0";
  const fixed = q.get("clock") === "fixed";
  const still = q.get("still") === "1";
  let t = 0;
  let n = 0;
  let last = performance.now();

  const advance = (dt: number) => {
    t += dt;
    const v = viewFor(def, innerWidth < innerHeight);
    const m = input.take();
    drag = dragStep(drag, { dx: m.dx, dy: m.dy, held: m.held, idle: reduced ? 0 : v.spin, swing: v.swing > 0 }, dt);
    const yaw = String(Math.round(drag.yaw * 100) / 100);
    if (canvas.dataset.yaw !== yaw) canvas.dataset.yaw = yaw;
    writeMat3(a.rot, (reduced ? 0 : t * v.spin) + drag.yaw, v.tilt, v.pitch, v.drag ? drag.pitch : 0);
    b.rot.set(a.rot);
    for (let col = 0; col < 3; col++)
      for (let row = 0; row < 3; row++)
        delta[col * 3 + row] =
          a.rot[row]! * prev[col]! + a.rot[3 + row]! * prev[3 + col]! + a.rot[6 + row]! * prev[6 + col]!;
    const fresh = n === 0;
    a.delta = fresh ? IDENTITY3 : delta;
    b.delta = a.delta;
    prev.set(a.rot);
    for (const s of [a, b]) {
      s.scale = scale;
      [s.c0, s.c1] = pairs[theme];
    }
    frame.time = t;
    frame.dt = dt;
    frame.intro = still || reduced ? 1 : Math.min(1, t / 2.6);
    frame.beat = (t % 6) / 6;
    frame.pulse = def.pulse?.(t) ?? 0.5 + 0.5 * Math.sin(t * 12.566);
    engine.frame(frame);
    canvas.dispatchEvent(new Event("frame"));
    canvas.dataset.frames = String(++n);
  };
  const tick = (now: number) => {
    advance(reduced ? 0 : fixed ? FIXED_DT : Math.min((now - last) / 1000, 1 / 20));
    last = now;
    if (still && n >= STILL_FRAMES) canvas.dataset.settled = "1";
    else if (!reduced) requestAnimationFrame(tick);
  };
  // Lets e2e step the sim deterministically and switch dispersion without waiting on frame rate.
  (window as unknown as { __dev: unknown }).__dev = {
    engine,
    run(frames: number, dt: number, d?: 0 | 1 | 2 | 3) {
      if (d !== undefined) frame.dispersion = d;
      for (let k = 0; k < frames; k++) advance(dt);
    },
  };
  requestAnimationFrame(tick);
}
