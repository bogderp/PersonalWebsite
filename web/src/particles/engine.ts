import { rendererString } from "./gl";
import { GROUND } from "./ground";
import { FOV, VIEW_H } from "./view";
import { mulberry } from "./rand";
import { remapTrio } from "./formations/trio-layout";
import { L_TABLE } from "./modes/train";
import { SKY_COPIES } from "./sky-protocol";
import { pointFrag, quadVert, renderVert, simFrag, staticVert } from "./shaders";
import type { V3 } from "./flight";
import { BIKES_DEFAULT } from "./modes/bike";
import { FW_SLOTS, FW_STRIDE } from "./fireworks";
import type { Formation } from "./types";

export interface Side {
  index: number;
  rot: Float32Array; // mat3, column-major
  delta: Float32Array; // rotation since last frame (rot * prevRot^T)
  off: Float32Array;
  scale: number;
  draw: number;
  c0: Float32Array;
  c1: Float32Array;
  /** Two-up grid (2 or 3 models), each turning about its own cell; 0 or absent = one model. */
  group?: number;
  /** Two-up only: each model's own rotation and frame delta, 3 mat3 back to back (shaders.ts cellOf order). */
  cells?: Float32Array;
  cellDelta?: Float32Array;
}

export interface FrameInput {
  a: Side;
  b: Side;
  morph: number;
  /** 1 while morphing between fly-by detail variants: moved points swap place unseen instead of flying. */
  jump?: number;
  /** True for one frame: every point lands on its target without travelling. */
  snap?: boolean;
  /** 0..1 through a timeline jump's drop-and-print transition; 0 = off. */
  print?: number;
  /** Scroll transition style (shader styled()); 0 = the legacy drift. */
  style?: number;
  /** Page scroll (world units) at A's and B's rest, while a jump or styled scroll plays. */
  ends?: [number, number] | undefined;
  time: number;
  dt: number;
  intro: number;
  /** Page-load arrangement (intro.ts INTRO_KIND) and its entry side, -1 left or 1 right. */
  introKind?: number;
  introSide?: number;
  mouse: Float32Array;
  mouseVel: Float32Array;
  mouseOn: number;
  yaw: number;
  pitch: number;
  hot: Float32Array;
  /** Overrides the ground, e.g. for a tint. */
  clear?: Float32Array;
  beat: number; // 0..1 within the current beat
  dispersion: 0 | 1 | 2 | 3;
  alt: Float32Array; // 3 x rgb
  pulse: number; // 0..1
  /** 0..1 brightness removed from every particle; default 0. */
  dim?: number;
  /** Multiplies the density-based gain: a small canvas with a full grid otherwise draws dim. Default 1. */
  gain?: number;
  /** Page scroll in world units, for the page dust's parallax; default 0. */
  scroll?: number;
  fly?: FlyView | undefined;
  /** The helicopter's live hub (formation space), yaw and bank in radians; absent leaves it at its baked pose. */
  /** `boom` 0..1 scatters the craft's points outward after a mid-air crash; absent = 0. */
  heli?: { at: V3; yaw: number; bank: number; tilt: number; vis: number; boom?: number } | undefined;
  /** Other pilots, one per baked copy (index = copy); null or absent hides that copy. */
  peers?: readonly (PeerDraw | null)[] | undefined;
  /** The fireworks show's live shells, packed per launch slot (fireworks.ts packSlots); absent = none. */
  fireworks?: Float32Array | undefined;
  /** 0..1 share of the Lakefront Trail cyclists shown; absent = BIKES_DEFAULT. */
  bikes?: number | undefined;
}

/** Another pilot's helicopter, like `heli`: hub in formation space, angles in radians, vis 0..1. */
export interface PeerDraw {
  at: V3;
  yaw: number;
  bank: number;
  tilt: number;
  vis: number;
  /** 0..1 crash scatter, as on `heli`. */
  boom?: number;
}

/** A free camera that replaces yaw/pitch; `w` is how far the blend into it has gone (fades the page dust). */
export interface FlyView {
  view: Float32Array;
  /** NDC shift of the image centre, so the aim lands in the formation's region, not behind the copy. */
  lens: Float32Array;
  /** Distance at which points draw at their nominal size, and the depth-fog scale relative to the preset's. */
  ref: number;
  fog: number;
  /** Distance over which points fade in from the near plane, and a gain boost for sparse close-ups. */
  near: number;
  gain: number;
  maxPoint: number;
  w: number;
}

type GL = WebGL2RenderingContext;
const FW_NONE = new Float32Array(FW_SLOTS * FW_STRIDE);

type TimerGL = Pick<GL, "createQuery" | "deleteQuery" | "beginQuery" | "endQuery" | "getQueryParameter" | "getParameter" | "getExtension" | "QUERY_RESULT" | "QUERY_RESULT_AVAILABLE">;
const RING = 4;

/**
 * GPU ms per frame from EXT_disjoint_timer_query_webgl2, read a few frames late from a fixed ring
 * so the frame path allocates nothing. A disjoint event voids every query in flight.
 */
export class GpuTimer {
  private qs: WebGLQuery[] = [];
  private live = new Uint8Array(RING);
  private stale = new Uint8Array(RING);
  private head = 0;
  private tail = 0;
  private open = false;
  private elapsed = 0;
  private disjoint = 0;
  /** Newest valid sample not yet taken, or -1. */
  private latest = -1;

  static create(gl: TimerGL): GpuTimer | null {
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    return ext ? new GpuTimer(gl, ext.TIME_ELAPSED_EXT, ext.GPU_DISJOINT_EXT) : null;
  }

  private constructor(private gl: TimerGL, elapsed: number, disjoint: number) {
    this.elapsed = elapsed;
    this.disjoint = disjoint;
    for (let i = 0; i < RING; i++) this.qs.push(gl.createQuery()!);
  }

  begin() {
    this.poll();
    // All queries still in flight: skip timing this frame rather than block.
    if (this.live[this.head]) return;
    this.gl.beginQuery(this.elapsed, this.qs[this.head]!);
    this.open = true;
  }

  end() {
    if (!this.open) return;
    this.gl.endQuery(this.elapsed);
    this.open = false;
    this.live[this.head] = 1;
    this.stale[this.head] = 0;
    this.head = (this.head + 1) % RING;
  }

  take(): number {
    const v = this.latest;
    this.latest = -1;
    return v;
  }

  destroy() {
    for (const q of this.qs) this.gl.deleteQuery(q);
    this.qs.length = 0;
  }

  private poll() {
    const gl = this.gl;
    if (gl.getParameter(this.disjoint)) for (let i = 0; i < RING; i++) if (this.live[i]) this.stale[i] = 1;
    while (this.live[this.tail]) {
      const q = this.qs[this.tail]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      if (!this.stale[this.tail] && ns > 0) this.latest = ns / 1e6;
      this.live[this.tail] = 0;
      this.tail = (this.tail + 1) % RING;
    }
  }
}

// One step per 60 Hz frame (stiffest spring: omega*h ~ 0.1); SLACK absorbs rAF jitter so a 16.9 ms
// frame doesn't pay a second step. The 1/20 s clamp still splits into three 1/60 s steps.
const MAX_STEP = 1 / 60;
const SLACK = 0.15;
const MAX_SUBSTEPS = 3;
const MAX_DT = 1 / 20;
// Past any grid row: no snap or fade pending.
const NO_ROW = 1 << 30;
const FADE_S = 0.4;
const IDENTITY = /* @__PURE__ */ new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const IDENTITY_3X = /* @__PURE__ */ new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
const tripled = new Float32Array(27);
// A side without per-model matrices turns every cell as one.
function triple(m: Float32Array): Float32Array {
  for (let c = 0; c < 3; c++) tripled.set(m, c * 9);
  return tripled;
}

export function substeps(dt: number): { steps: number; h: number } {
  const d = Math.min(dt, MAX_DT);
  if (!(d > 0)) return { steps: 0, h: 0 };
  const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(d / MAX_STEP - SLACK)));
  return { steps, h: d / steps };
}

function compile(gl: GL, vs: string, fs: string): WebGLProgram {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

export class Engine {
  readonly simulated: boolean;
  readonly renderer: string;
  readonly size: number;
  readonly viewH = VIEW_H;
  readonly fov = FOV;
  readonly camZ: number;
  private gl: GL;
  private rows: number;
  private dead: "lost" | "destroyed" | null = null;
  private targets: { pos: WebGLTexture; aux: WebGLTexture }[] = [];
  private state: { pos: WebGLTexture; vel: WebGLTexture; fb: WebGLFramebuffer }[] = [];
  private cur = 0;
  /** Texture uploads so far and sim time stepped by the last frame; the worker reports both to e2e. */
  uploads = 0;
  stepped = 0;
  private simProg?: WebGLProgram;
  private drawProg: WebGLProgram;
  private lTable: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject;
  private loc = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  private proj = new Float32Array(16);
  private projLens = new Float32Array(16);
  private viewM = new Float32Array(16);
  private seeVP = new Float32Array(16);
  private peerA = new Float32Array(4 * SKY_COPIES);
  private peerB = new Float32Array(4 * SKY_COPIES);
  private peerC = new Float32Array(4 * SKY_COPIES);
  private drawBufs: number[];
  private timer: GpuTimer | null;
  /** Rows revealed by a step-up snap on the next sim step, then fade in from `fadeT0`. */
  private snapRow = NO_ROW;
  private fadeRow = NO_ROW;
  private fadeT0 = -1;
  /** Texels of `slot` whose target a rebuild changed; they land in place on the next step it is drawn. */
  private snapMask: { slot: number; tex: WebGLTexture } | null = null;
  private onLost = (e: Event) => {
    e.preventDefault();
    this.destroy("lost");
  };

  constructor(
    private canvas: HTMLCanvasElement | OffscreenCanvas,
    o: { size: number; simulate: boolean; preserve?: boolean },
  ) {
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: !!o.preserve,
    }) as GL | null;
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    this.size = o.size;
    this.rows = o.size;
    this.renderer = rendererString(gl);
    this.camZ = this.viewH / 2 / Math.tan(this.fov / 2);
    this.drawBufs = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
    canvas.addEventListener("webglcontextlost", this.onLost);
    // Sim state packs hues/morph into .w, which needs full float precision.
    let sim = o.simulate && !!gl.getExtension("EXT_color_buffer_float");
    this.vao = gl.createVertexArray()!;
    if (sim) {
      this.simProg = compile(gl, quadVert, simFrag);
      const n = o.size * o.size;
      const init = new Float32Array(n * 4);
      // Seeded so a fixed-clock run is reproducible.
      const rnd = mulberry(1);
      for (let i = 0; i < n; i++) {
        init[i * 4] = (rnd() - 0.5) * 30;
        init[i * 4 + 1] = (rnd() - 0.5) * 18;
        init[i * 4 + 2] = (rnd() - 0.5) * 10 - 2;
      }
      for (let k = 0; k < 2; k++) {
        const pos = this.tex(init);
        const vel = this.tex(null);
        const fb = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pos, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, vel, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) sim = false;
        this.state.push({ pos, vel, fb });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    this.simulated = sim;
    this.drawProg = compile(gl, sim ? renderVert : staticVert, pointFrag);
    this.timer = GpuTimer.create(gl);
  }

  /** Whether `takeGpu` can ever report; false sends quality to probing by frame time alone. */
  get timed() {
    return !!this.timer;
  }

  /** GPU ms of the newest frame whose timing came back since the last call, or -1. */
  takeGpu(): number {
    return this.timer?.take() ?? -1;
  }

  get count() {
    return this.rows * this.size;
  }

  get pixelRatio() {
    return this.dpr;
  }

  get aspect() {
    return this.cssW / this.cssH;
  }

  /** World units per CSS pixel on the z=0 plane. */
  get worldPerPx() {
    return this.viewH / this.cssH;
  }

  /** Adaptive quality: simulate and draw only the first `frac` of rows (formations are shuffled, so it's a uniform subset). */
  setFraction(frac: number) {
    this.live();
    const rows = Math.max(16, Math.round(this.size * frac));
    // Rows past the old count sat unsimulated at stale positions; without this they fly in.
    if (rows > this.rows && this.simulated) {
      this.snapRow = Math.min(this.snapRow, this.rows);
      this.fadeRow = Math.min(this.fadeRow, this.rows);
      this.fadeT0 = -1;
    }
    this.rows = rows;
  }

  setFormation(slot: number, f: Formation, changed?: Uint8Array) {
    this.live();
    const gl = this.gl;
    const old = this.targets[slot];
    if (old) {
      gl.deleteTexture(old.pos);
      gl.deleteTexture(old.aux);
    }
    this.targets[slot] = { pos: this.tex(f.pos), aux: this.tex(f.aux) };
    if (this.snapMask && (changed || this.snapMask.slot === slot)) {
      gl.deleteTexture(this.snapMask.tex);
      this.snapMask = null;
    }
    if (changed && this.simulated) {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.size, this.size, 0, gl.RED, gl.UNSIGNED_BYTE, changed);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this.snapMask = { slot, tex: t };
    }
  }

  resize(w: number, h: number, dpr: number) {
    this.live();
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cssW = w;
    this.cssH = h;
    const f = 1 / Math.tan(this.fov / 2);
    const near = 0.1,
      far = 100,
      nf = 1 / (near - far);
    this.proj.fill(0);
    this.proj[0] = f / this.aspect;
    this.proj[5] = f;
    this.proj[10] = (far + near) * nf;
    this.proj[11] = -1;
    this.proj[14] = 2 * far * near * nf;
  }

  /** Sim positions (RGBA per point) for tests and the dev page; empty without the GPU sim. */
  readState(): Float32Array {
    this.live();
    if (!this.simulated) return new Float32Array(0);
    const gl = this.gl;
    const out = new Float32Array(this.size * this.size * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.state[this.cur]!.fb);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, this.size, this.size, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  frame(f: FrameInput) {
    remapTrio(f);
    this.live();
    this.timer?.begin();
    try {
      this.render(f);
    } finally {
      this.timer?.end();
    }
  }

  /** Simulates one frame without drawing it, so a still (dev still=1) reaches its settled state at compute cost only. */
  step(f: FrameInput) {
    remapTrio(f);
    this.live();
    this.stepped = 0;
    if (!this.targets[f.a.index] || !this.targets[f.b.index] || !this.simulated || !this.simProg || f.dt <= 0) return;
    this.gl.bindVertexArray(this.vao);
    this.simulate(f);
  }

  private render(f: FrameInput) {
    const gl = this.gl;
    const ta = this.targets[f.a.index];
    const tb = this.targets[f.b.index];
    const ground = f.clear ?? GROUND;
    gl.bindVertexArray(this.vao);
    this.stepped = 0;
    if (ta && tb && this.simulated && this.simProg && f.dt > 0) this.simulate(f);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(ground[0]!, ground[1]!, ground[2]!, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!ta || !tb) return;
    const p = this.drawProg;
    gl.useProgram(p);
    if (this.simulated) {
      const s = this.state[this.cur]!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.pos);
      gl.uniform1i(this.u(p, "uPos"), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, s.vel);
      gl.uniform1i(this.u(p, "uVel"), 1);
      this.bindTargets(p, f, 2);
    } else {
      this.bindTargets(p, f, 0);
    }
    gl.uniform3fv(this.u(p, "uA0"), f.a.c0);
    gl.uniform3fv(this.u(p, "uA1"), f.a.c1);
    gl.uniform3fv(this.u(p, "uB0"), f.b.c0);
    gl.uniform3fv(this.u(p, "uB1"), f.b.c1);
    gl.uniform3fv(this.u(p, "uHot"), f.hot);
    gl.uniform1i(this.u(p, "uSize"), this.size);
    const fly = f.fly;
    if (fly) {
      // Off-axis projection: clip.x += lens.x * clip.w.
      this.projLens.set(this.proj);
      this.projLens[8] = -fly.lens[0]!;
      this.projLens[9] = -fly.lens[1]!;
    }
    gl.uniformMatrix4fv(this.u(p, "uProj"), false, fly ? this.projLens : this.proj);
    if (fly) this.viewM.set(fly.view);
    else this.writeView(f.yaw, f.pitch);
    gl.uniformMatrix4fv(this.u(p, "uView"), false, this.viewM);
    if (this.simulated) {
      // Hidden until snapped (fadeT0 < 0), then a short fade; a clock reset ends it.
      const t = this.fadeT0 < 0 ? 0 : (f.time - this.fadeT0) / FADE_S;
      if (this.fadeT0 >= 0 && (t >= 1 || t < 0)) this.fadeRow = NO_ROW;
      gl.uniform1i(this.u(p, "uFadeRow"), this.fadeRow);
      gl.uniform1f(this.u(p, "uFade"), Math.min(1, Math.max(0, t)));
    }
    const density = this.count / (this.cssW * this.cssH);
    gl.uniform1f(this.u(p, "uPoint"), 2.3 * this.dpr * (this.cssW < 700 ? 0.85 : 1));
    gl.uniform1f(this.u(p, "uCamZ"), fly?.ref ?? this.camZ);
    gl.uniform1f(this.u(p, "uFog"), fly?.fog ?? 1);
    gl.uniform1f(this.u(p, "uMaxPoint"), fly?.maxPoint ?? 64);
    gl.uniform1f(this.u(p, "uFly"), fly?.w ?? 0);
    gl.uniform1f(this.u(p, "uDim"), f.dim ?? 0);
    gl.uniform1f(this.u(p, "uGain"), Math.min(0.75, 0.05 / Math.max(density, 0.01)) * (fly?.gain ?? 1) * (f.gain ?? 1));
    gl.uniform1f(this.u(p, "uNear"), fly?.near ?? 0.25);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }

  destroy(why: "lost" | "destroyed" = "destroyed") {
    if (this.dead) return;
    this.dead = why;
    const gl = this.gl;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    for (const t of this.targets) {
      if (!t) continue;
      gl.deleteTexture(t.pos);
      gl.deleteTexture(t.aux);
    }
    if (this.lTable) gl.deleteTexture(this.lTable);
    if (this.snapMask) gl.deleteTexture(this.snapMask.tex);
    for (const s of this.state) {
      gl.deleteTexture(s.pos);
      gl.deleteTexture(s.vel);
      gl.deleteFramebuffer(s.fb);
    }
    if (why === "destroyed") this.timer?.destroy();
    if (this.simProg) gl.deleteProgram(this.simProg);
    gl.deleteProgram(this.drawProg);
    gl.deleteVertexArray(this.vao);
    if (why === "destroyed") gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private live() {
    if (this.dead) throw new Error(`Engine is ${this.dead === "lost" ? "WebGL context lost" : "destroyed"}`);
  }

  private tex(data: Float32Array | null): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, this.size, this.size, 0, gl.RGBA, gl.FLOAT, data);
    this.uploads++;
    return t;
  }

  private table(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, L_TABLE.width, 1, 0, gl.RGBA, gl.FLOAT, L_TABLE.data);
    return t;
  }

  private u(p: WebGLProgram, name: string) {
    let m = this.loc.get(p);
    if (!m) this.loc.set(p, (m = new Map()));
    let l = m.get(name);
    if (l === undefined) m.set(name, (l = this.gl.getUniformLocation(p, name)));
    return l;
  }

  private bindSide(p: WebGLProgram, side: Side, unit: number, isA: boolean) {
    const gl = this.gl;
    const t = this.targets[side.index]!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.pos);
    gl.uniform1i(this.u(p, isA ? "uTA" : "uTB"), unit);
    gl.activeTexture(gl.TEXTURE0 + unit + 1);
    gl.bindTexture(gl.TEXTURE_2D, t.aux);
    gl.uniform1i(this.u(p, isA ? "uXA" : "uXB"), unit + 1);
    gl.uniformMatrix3fv(this.u(p, isA ? "uRotA" : "uRotB"), false, side.rot);
    gl.uniform3fv(this.u(p, isA ? "uOffA" : "uOffB"), side.off);
    gl.uniform1f(this.u(p, isA ? "uScaleA" : "uScaleB"), side.scale);
    gl.uniform1f(this.u(p, isA ? "uDrawA" : "uDrawB"), side.draw);
    gl.uniform1f(this.u(p, isA ? "uGroupA" : "uGroupB"), side.group ?? 0);
    gl.uniformMatrix3fv(this.u(p, isA ? "uCellA" : "uCellB"), false, side.cells ?? triple(side.rot));
  }

  private bindTargets(p: WebGLProgram, f: FrameInput, unit0: number) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.lTable ??= this.table());
    gl.uniform1i(this.u(p, "uLT"), 6);
    this.bindSide(p, f.a, unit0, true);
    this.bindSide(p, f.b, unit0 + 2, false);
    gl.uniform1f(this.u(p, "uMorph"), f.morph);
    gl.uniform1f(this.u(p, "uJump"), f.jump ?? 0);
    gl.uniform1f(this.u(p, "uPrint"), f.print ?? 0);
    gl.uniform1i(this.u(p, "uStyle"), f.style ?? 0);
    gl.uniform3f(this.u(p, "uEnds"), f.ends?.[0] ?? 0, f.ends?.[1] ?? 0, f.ends ? 1 : 0);
    if (f.jump && f.fly) {
      // Same lens-shifted projection as the render, times the fly view, for the shader's off-screen test.
      const pr = this.projLens, v = f.fly.view, o = this.seeVP;
      pr.set(this.proj);
      pr[8] = -f.fly.lens[0]!;
      pr[9] = -f.fly.lens[1]!;
      for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++) {
          let s = 0;
          for (let k = 0; k < 4; k++) s += pr[k * 4 + r]! * v[c * 4 + k]!;
          o[c * 4 + r] = s;
        }
      gl.uniformMatrix4fv(this.u(p, "uSeeVP"), false, o);
    }
    gl.uniform1f(this.u(p, "uTime"), f.time);
    const hl = f.heli;
    gl.uniform4f(this.u(p, "uHeli"), hl?.at[0] ?? 0, hl?.at[1] ?? 0, hl?.at[2] ?? 0, hl?.yaw ?? 0);
    gl.uniform4f(this.u(p, "uHeliB"), hl?.bank ?? 0, hl ? 1 : 0, hl?.vis ?? 1, hl?.tilt ?? 0);
    gl.uniform4f(this.u(p, "uHeliC"), hl?.boom ?? 0, 0, 0, 0);
    const pa = this.peerA, pb = this.peerB, pc = this.peerC;
    for (let k = 0; k < SKY_COPIES; k++) {
      const pd = f.peers?.[k];
      pa[k * 4] = pd?.at[0] ?? 0;
      pa[k * 4 + 1] = pd?.at[1] ?? 0;
      pa[k * 4 + 2] = pd?.at[2] ?? 0;
      pa[k * 4 + 3] = pd?.yaw ?? 0;
      pb[k * 4] = pd?.bank ?? 0;
      pb[k * 4 + 1] = pd ? 1 : 0;
      pb[k * 4 + 2] = pd?.vis ?? 0;
      pb[k * 4 + 3] = pd?.tilt ?? 0;
      pc[k * 4] = pd?.boom ?? 0;
    }
    gl.uniform4fv(this.u(p, "uPeer"), pa);
    gl.uniform4fv(this.u(p, "uPeerB"), pb);
    gl.uniform4fv(this.u(p, "uPeerC"), pc);
    gl.uniform4fv(this.u(p, "uFw"), f.fireworks ?? FW_NONE);
    gl.uniform1f(this.u(p, "uBikes"), f.bikes ?? BIKES_DEFAULT);
    gl.uniform1f(this.u(p, "uIntro"), f.intro);
    gl.uniform1i(this.u(p, "uIntroKind"), f.introKind ?? 0);
    gl.uniform1f(this.u(p, "uIntroSide"), f.introSide ?? 1);
    gl.uniform1f(this.u(p, "uBeat"), f.beat);
    gl.uniform1f(this.u(p, "uPulse"), f.pulse);
    gl.uniform3fv(this.u(p, "uAlt"), f.alt);
    const hh = this.viewH / 2;
    gl.uniform4f(this.u(p, "uField"), hh * this.aspect, hh, this.camZ, f.scroll ?? 0);
  }

  private simulate(f: FrameInput) {
    const gl = this.gl;
    const p = this.simProg!;
    gl.useProgram(p);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.size, this.rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.state[0]!.fb);
    gl.drawBuffers(this.drawBufs);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.state[1]!.fb);
    gl.drawBuffers(this.drawBufs);
    gl.uniform1i(this.u(p, "uPos"), 0);
    gl.uniform1i(this.u(p, "uVel"), 1);
    this.bindTargets(p, f, 2);
    gl.uniform1i(this.u(p, "uSize"), this.size);
    // The fly-by sees the city from a few hundred metres, where the idle swirl alone smears a lion (owner: "low res").
    const still = 1 - 0.95 * (f.fly?.w ?? 0);
    gl.uniform1f(this.u(p, "uTurb"), 0.35 * still);
    gl.uniform1i(this.u(p, "uDispersion"), f.dispersion);
    gl.uniform3fv(this.u(p, "uMouse"), f.mouse);
    gl.uniform3fv(this.u(p, "uMouseVel"), f.mouseVel);
    gl.uniform1f(this.u(p, "uMouseOn"), f.mouseOn * still);
    gl.uniform1f(this.u(p, "uRadius"), Math.max(0.75, Math.min(1.25, this.viewH * this.aspect * 0.06)));
    const { steps, h } = substeps(f.dt);
    this.stepped = steps * h;
    // Off screen the mask is dropped: the slot's next appearance morphs in anyway.
    const mask = this.snapMask && (f.a.index === this.snapMask.slot || f.b.index === this.snapMask.slot) ? this.snapMask : null;
    if (mask) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, mask.tex);
      gl.uniform1i(this.u(p, "uSnapMask"), 7);
    }
    for (let s = 0; s < steps; s++) {
      gl.uniform1i(this.u(p, "uSnapRow"), s === 0 ? (f.snap ? 0 : this.snapRow) : NO_ROW);
      gl.uniform1i(this.u(p, "uSnapOn"), s === 0 && mask ? 1 : 0);
      this.simStep(f, h, f.time - steps * h + h * (s + 1), s === 0);
    }
    if (steps && this.snapMask) {
      gl.deleteTexture(this.snapMask.tex);
      this.snapMask = null;
    }
    if (steps && this.snapRow !== NO_ROW) {
      this.snapRow = NO_ROW;
      this.fadeT0 = f.time;
    }
  }

  private simStep(f: FrameInput, h: number, time: number, first: boolean) {
    const gl = this.gl;
    const p = this.simProg!;
    const src = this.state[this.cur]!;
    const dst = this.state[1 - this.cur]!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.pos);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, src.vel);
    gl.uniform1f(this.u(p, "uDt"), h);
    gl.uniform1f(this.u(p, "uTime"), time);
    // rigid carry only once per frame
    gl.uniformMatrix3fv(this.u(p, "uDeltaA"), false, first ? f.a.delta : IDENTITY);
    gl.uniformMatrix3fv(this.u(p, "uDeltaB"), false, first ? f.b.delta : IDENTITY);
    gl.uniformMatrix3fv(this.u(p, "uCellDA"), false, first ? (f.a.cellDelta ?? triple(f.a.delta)) : IDENTITY_3X);
    gl.uniformMatrix3fv(this.u(p, "uCellDB"), false, first ? (f.b.cellDelta ?? triple(f.b.delta)) : IDENTITY_3X);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
  }

  private writeView(yaw: number, pitch: number) {
    // Rx(pitch) * Ry(yaw), then translate by -camZ; column-major
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cx = Math.cos(pitch),
      sx = Math.sin(pitch);
    const v = this.viewM;
    v[0] = cy; v[1] = sx * sy; v[2] = -cx * sy; v[3] = 0;
    v[4] = 0; v[5] = cx; v[6] = sx; v[7] = 0;
    v[8] = sy; v[9] = -sx * cy; v[10] = cx * cy; v[11] = 0;
    v[12] = 0; v[13] = 0; v[14] = -this.camZ; v[15] = 1;
  }
}
