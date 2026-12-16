// Scroll-driven story director: one rAF loop drives Lenis, the engine, the timeline and the
// builds. Layout is read on resize only, never in the frame loop.
import { SKY_COPIES } from "./sky-protocol";
import { openSplit } from "./formations/open-split";
import { createDebug } from "./debug";
import Lenis, { type VirtualScrollData } from "lenis";
import { createPager, pagerStops } from "./pager";
import type { BuildReply, BuildRequest } from "./build.worker";
import { BuildCache, changedDots, GPU_SLOTS, GpuSlots } from "./builds";
import type { FlyView, FrameInput, PeerDraw, Side } from "./engine";
import type { Sky } from "./sky-net";
import { remoteEngine, type EngineLike } from "./engine-host";
import { CODA_AT, FINALE_AT, FW_SLOTS, FW_STRIDE, SHOW_LEAD_S, forcedClock, packSlots, showAt, type ShowClock, type ShowState } from "./fireworks";
import { countFrame, seededRandom } from "./testhooks";
import { bookWatch, cutToWatch, dropWatch, flightAhead, flyNext, flightPose, flightPoseAhead, flightStop, lookAt, planStops, startFlight, type Flight, type FlightSpec, type Planned, type V3 } from "./flight";
import { pickIntro, type IntroPick } from "./intro";
import type { Studio } from "./studio";
import { createMarker } from "./marks";
import { createPilot } from "./pilot";
import { heliPose, type HeliPose } from "./heli-path";
import type { HeliHit } from "./pilot-touch";
import { typeIn } from "./typein";
import { candidates, faded, fits, layTag, mountBanner, occluded, projectView, type Anchor, type BannerView, type Bounds, type Metrics, type Tag } from "./tour-banner";
import { NAMES_CAP, TAGS, arrivedAtFirst, declutter, stacked, keeps, lifePhase, mustCut, shapes, step, tagCap, tagOptions, tierOf, type Item, type Life, type Opt } from "./tour-tags";
import { placeholder } from "./formations/placeholder";
import { isSoftwareRenderer, probeRenderer } from "./gl";
import { FORMATIONS, type FormationId } from "./ids";
import { createInput, dragStep, type DragState } from "./input";
import { createTilt } from "./tilt";
import { BIKES_LEVELS } from "./modes/bike";
import { GROUND } from "./ground";
import { pairsFor, type ActColors } from "./palette";
import { GROW_LEVEL, LEVELS, Ladder, learnedWriter, loadLearned, sizeDown, sizeUp, startQuality, type Size, type Step } from "./quality";
import { loadFormation, rememberDef, type Loaded } from "./registry";
import { VIEW_H, FOV } from "./view";
import { VIA_S, viaOf, viaStage } from "./via";
import { easeInOutExpo, jumpDuration, viewFor } from "./scroll";
import { localDeltaM, localToPlan, planToLocal } from "./frame";
import { DEG, clamp01, damp, smooth } from "./math";
import type {
  BuildCtx,
  DispersionId,
  Formation,
  FormationDef,
  PaletteId,
  ScreenMap,
  StoryApi,
  StoryOptions,
  View,
} from "./types";
import { GRID } from "./formations/composite";
import { applyTwoUp, setTrio } from "./two-up";
import { cellAt, cellPivots, gridPoint, stepCells } from "./cells";
import { groupFor, trioVariant } from "./formations/trio-layout";
import { applyDeck, pairAt, screensOf } from "./deck";

declare global {
  interface Window {
    __particles?: StoryApi;
  }
}

const INTRO_S = 2.6;
// Per intro (owner): santa at a sleigh's pace, then "a touch faster"; draw is twelve chunks then the letters; swarm, wipe and blinds fast.
const INTRO_LEN: Partial<Record<string, number>> = { santa: 5.2, draw: 4.5, swarm: 2, wipe: 1.6, blinds: 1.6, resolve: 1.8, reels: 1.8 };
const MOBILE_DIM = 0.55;
const HEIGHT_ONLY_PX = 120;
const IDENTITY3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const REST: DragState = { yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 };
const restCells = () => [REST, REST, REST];

// Shader group code (two-up.ts kind; trios carry the ?trio= variant as remapTrio sends it).
function groupOf(el: HTMLElement): number {
  if (el.dataset.group === "duo") return 2;
  if (el.dataset.group !== "trio") return 0;
  const v = trioVariant();
  return v < 0 ? 3 : groupFor(v);
}

// d = rot * prev^T, column-major.
function relRot(d: Float32Array, rot: Float32Array, pr: Float32Array) {
  for (let col = 0; col < 3; col++)
    for (let row = 0; row < 3; row++) d[col * 3 + row] = rot[row]! * pr[col]! + rot[3 + row]! * pr[3 + col]! + rot[6 + row]! * pr[6 + col]!;
}
const HOT = new Float32Array([1, 0.93, 0.88]);
const DEFAULT_ALT = new Float32Array([1, 0.4, 0.3, 0.4, 1, 0.6, 0.4, 0.6, 1]);
const DISPERSION: Record<DispersionId, 0 | 1 | 2 | 3> = { flow: 0, ripple: 1, scatter: 2, orbit: 3 };
const CAM_Z = VIEW_H / 2 / Math.tan(FOV / 2);
/** Flight, in local units per unit of formation scale: nominal-size distance, fog scale, near fade. */
const FLY_REF = 4;
const FLY_FOG = 2;
const FLY_NEAR = 0.4;
const FLY_DIM = 0.3;
/** Portrait screens fly this much farther back along the line of sight; a narrow frame needs more city around the landmark. */
const FLY_BACK_PORTRAIT = 1.8;
/** Pull-back when the copy leaves tablets a narrow or thin free area, so a swinging camera keeps each stop inside it. */
const FLY_BACK_TIGHT = 5;

interface BeatInfo {
  el: HTMLElement;
  index: number;
  act: number;
  id: FormationId;
  key: string;
  camera: string | undefined;
  actionAsk: HTMLElement | null;
  /** Waypoint stand-in: takes the arriving beat's place and shows another formation. */
  via?: true;
}
interface Place {
  off: Float32Array;
  scale: number;
  // Document-space y of the h1 centre; the name formation follows it as the page scrolls.
  trackY: number | null;
}

// Rx(pitch) * Rz(tilt) * Rx(sway) * Ry(spin), column-major, written in place.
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

const buildKey = (id: string, focus: number | undefined) => `${id}${focus ? `--f${focus}` : ""}`;
const detailKey = (key: string, landmarks: number[]) => `${key}--d${landmarks.join(".")}`;
/** Seconds into a leg before the next landmark's variant is wanted; dots still on screen wait to swap until they are not. */
const DETAIL_HOLD_S = 2.5;
/** Timeline jump: morph length, copy fade each way, and how long to wait for the target's build before scrolling normally. */
const JUMP_S = 2.6;
// `fast` is the default: owner reported a 2-3 s lag before the copy after a timeline pick.
const JUMP_FAST_S = 1.1;
const JUMP_CUT_S = 0.05;
const JUMP_FADE_S = 0.22;
const JUMP_WAIT_S = 6;
// After this the jump prints the plain city instead; a longer wait reads as a frozen page (owner).
const ROUTE_WAIT_S = 1.2;
const STYLE_S = 1.6;
// Heading back to A, these play forward into A instead of scrubbing in reverse (print 5, siphon 9).
const BACK_STYLE: Partial<Record<number, number>> = { 1: 5, 2: 9 };
/** `?morph=<name>` pins one scroll transition (shader uStyle) for review; otherwise ROTATION plays in turn. */
const MORPH_STYLE: Partial<Record<string, number>> = { print: 1, siphon: 2, scan: 3, traces: 6, lattice: 7, reels: 8 };
const ROTATION = [1, 2, 3, 6, 7, 8];
const levelOf = (v: string | null) => (v !== null && /^\d$/.test(v) && Number(v) < LEVELS.length ? Number(v) : null);

const beatFocus = (el: HTMLElement) => Number(el.dataset.focus) || undefined;

/** A two-up grid's view is the 16:9 grid box; the shader turns each model about its own cell. */
function beatView(b: BeatInfo, def: FormationDef, portrait: boolean): View {
  const v = viewFor(def, portrait);
  return b.el.dataset.group ? { ...v, w: GRID.w, h: GRID.h } : v;
}

function readBeats(): BeatInfo[] {
  const acts = [...document.querySelectorAll<HTMLElement>("section.act")];
  return [...document.querySelectorAll<HTMLElement>("article.beat")].map((el, index) => {
    const raw = el.dataset.formation ?? "placeholder";
    const id = (raw in FORMATIONS ? raw : "placeholder") as FormationId;
    const focus = beatFocus(el);
    return {
      el,
      index,
      act: Math.max(0, acts.indexOf(el.closest<HTMLElement>("section.act")!)),
      id,
      key: buildKey(id, focus) + (el.dataset.group ? `--g${el.dataset.group}` : ""),
      camera: el.dataset.camera,
      actionAsk: el.querySelector<HTMLElement>(".api-status"),
    };
  });
}

function readActColors(): ActColors[] {
  return [...document.querySelectorAll<HTMLElement>("section.act")].map((s) => {
    const v = (n: string) => s.style.getPropertyValue(n).trim();
    return [v("--c1"), v("--c2")] as const;
  });
}

export async function startStory(opts: StoryOptions): Promise<StoryApi> {
  const { signal } = opts;
  const root = document.documentElement;
  // Read once here; the Studio's live controls change these values afterwards, not the query.
  const boot = new URLSearchParams(location.search);
  const rand = seededRandom(boot.get("seed"));
  const seeded = boot.has("seed");
  let morphPin = MORPH_STYLE[boot.get("morph") ?? ""] ?? 0;
  applyTwoUp();
  const decks = applyDeck();
  const beats = readBeats();
  if (!beats.length) throw new Error("no beats");
  // A deck's cards are beats of their own that share one screen; deckOf maps a beat to its deck.
  const deckOf = beats.map((b) => decks.findIndex((d) => d.cards.includes(b.el)));
  const screens = screensOf(beats.length, decks.map((d) => ({ first: deckOf.indexOf(decks.indexOf(d)), n: d.cards.length })));
  const boxOf = (b: BeatInfo) => decks[deckOf[b.index]!]?.el ?? b.el;
  const first = beats[0]!;
  const actColors = readActColors();
  const main = document.querySelector<HTMLElement>("main")!;
  const nameEl = first.el.querySelector<HTMLElement>("h1");

  const renderer = probeRenderer();
  if (renderer === null) throw new Error("WebGL2 unavailable");
  const software = isSoftwareRenderer(renderer);
  const conn = (navigator as { connection?: { saveData?: boolean } }).connection;
  const store = (() => {
    try {
      return localStorage;
    } catch {
      return undefined;
    }
  })();
  const pin = (({ "1024": 1024, "512": 512, "320": 320, "192": 192 }) as const)[boot.get("dots") ?? ""];
  const quality = startQuality({
    software,
    saveData: !!conn?.saveData,
    cores: navigator.hardwareConcurrency || 4,
    small: Math.min(innerWidth, innerHeight) < 700,
    coarse: matchMedia("(pointer: coarse)").matches,
    memory: (navigator as { deviceMemory?: number }).deviceMemory,
    renderer,
    pin,
    learned: pin ? null : loadLearned(store, renderer),
  });
  // Enough points for every landmark in full detail: the fly-by then never swaps detail variants.
  const allDetail = quality.size >= 512;

  const listeners = new AbortController();
  const on = <T extends EventTarget>(t: T, type: string, f: (e: never) => void, o: AddEventListenerOptions = {}) =>
    t.addEventListener(type, f as EventListener, { ...o, signal: listeners.signal });

  const reduceMq = matchMedia("(prefers-reduced-motion: reduce)");
  const mobileMq = matchMedia("(max-width: 767.98px)");
  let palette: PaletteId = "story";
  let dispersion: 0 | 1 | 2 | 3 = 0;

  // lvh keeps the backing store stable while the phone's address bar shows and hides.
  let canvas = document.createElement("canvas");
  canvas.id = "particles";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:fixed;inset:0;width:100%;height:100vh;height:100lvh;z-index:-1;pointer-events:none;display:block";
  // Under <html>, not <body>: body is a size container and would contain the fixed canvas.
  root.insertBefore(canvas, document.body);
  // One element per simultaneous tag, plus a hidden probe that only measures box sizes.
  const tagViews = Array.from({ length: NAMES_CAP }, () => mountBanner());
  const probe = mountBanner();
  probe.el.dataset.probe = "";
  for (const v of [probe, ...tagViews]) root.insertBefore(v.el, document.body);

  let engine: EngineLike;
  let remote = true;
  const engineOpts = { size: quality.size, simulate: true } as const;
  try {
    engine = await remoteEngine(canvas, engineOpts, {
      onFrame: (ms, gpu) => pushFrame(ms, gpu),
      onFail: (e) => {
        console.warn("particles stopped:", e);
        teardown();
      },
    });
  } catch (e) {
    console.warn("particles: worker engine unavailable, drawing on the main thread:", e);
    // A transferred canvas can't take a main-thread context, so the fallback gets a fresh one.
    remote = false;
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    try {
      // Lazy: the worker carries its own copy, so only this rare path pays for a second one.
      const { Engine } = await import("./engine");
      engine = new Engine(canvas, engineOpts);
    } catch (e) {
      canvas.remove();
      throw e;
    }
  }
  const waiters = new Map<number, { res: (f: Formation) => void; rej: (e: Error) => void }>();
  const n = quality.size * quality.size;
  let level = quality.level;
  let dead = false;
  let raf = 0;
  // Extra build workers spawn after first paint so a full prebuild takes a few seconds, not their sum.
  const pool: Worker[] = [];
  const owner = new Map<number, Worker>();
  let builds: BuildCache | null = null;
  let lenis: Lenis | null = null;
  let ro: ResizeObserver | null = null;
  let nameShown = false;
  const openShare: { sky?: number | undefined; name?: number | undefined } = {};
  // Must precede teardown(): the early reduced-motion and abort exits call it before the sky section.
  let sky: Sky | null = null;

  function teardown() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    listeners.abort();
    ro?.disconnect();
    lenis?.destroy();
    for (const w of pool) w.terminate();
    builds?.stop();
    sky?.destroy();
    for (const w of waiters.values()) w.rej(new Error("stopped"));
    try {
      engine.destroy();
    } catch {
      /* already lost */
    }
    canvas.remove();
    for (const v of tagViews) v.el.remove();
    probe.el.remove();
    if (nameEl) nameEl.style.opacity = "";
    main.style.touchAction = "";
    stopReveal();
    main.style.opacity = "";
    if (window.__particles === api) delete window.__particles;
    root.dataset.gl = "off";
  }
  let holdTo = 0;
  let hold = 0;
  let slow = 1;
  const api: StoryApi = {
    setPalette(id) {
      palette = id;
      refreshPairs();
    },
    setDispersion(id) {
      dispersion = DISPERSION[id];
    },
    destroy: teardown,
    screen: () => screenMap(),
    heli: () => heliNow,
    hold: (v) => (holdTo = v),
    slow: (f) => (slow = f),
    turnOf: (index, cell) => {
      const b = beats[index];
      return b ? turn(beatView(b, defs.get(b.id)?.def ?? placeholder, portrait), index) + (cellDrags[index]?.[cell ?? -1]?.yaw ?? 0) : 0;
    },
  };
  signal.addEventListener("abort", teardown);
  if (signal.aborted) {
    teardown();
    throw new Error("aborted");
  }
  on(canvas, "webglcontextlost", teardown);
  on(reduceMq, "change", () => reduceMq.matches && teardown());
  if (reduceMq.matches) {
    teardown();
    throw new Error("reduced motion");
  }

  // ---- builds ----------------------------------------------------------------------------
  // CPU buffers are cached for the previous, current and next act, so a morph never waits on a
  // rebuild. Only the six GPU slots are LRU: an act can hold more keys than slots.
  const font = getComputedStyle(root).getPropertyValue("--font-archivo").trim() || "sans-serif";
  const defs = new Map<FormationId, Loaded>();
  // Keys last built from a fallback def, with attempts so far; plan() retries each import twice at most.
  const retry = new Map<string, number>();
  let rid = 0;
  const spawn = (): Worker => {
    const w = new Worker(new URL("./build.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = ({ data }: MessageEvent<BuildReply>) => {
      const q = waiters.get(data.rid);
      waiters.delete(data.rid);
      owner.delete(data.rid);
      if ("error" in data) q?.rej(new Error(data.error));
      else q?.res({ pos: data.pos, aux: data.aux });
    };
    w.onerror = (e) => {
      e.preventDefault();
      for (const x of pool) x.terminate();
      pool.length = 0;
      for (const q of waiters.values()) q.rej(new Error("worker failed"));
      waiters.clear();
      owner.clear();
    };
    pool.push(w);
    return w;
  };
  try {
    spawn();
  } catch {
    /* builds fall back to the main thread */
  }
  const idlest = () => {
    const load = (w: Worker) => [...owner.values()].filter((x) => x === w).length;
    return pool.reduce((a, w) => (load(w) < load(a) ? w : a), pool[0]!);
  };

  let defLoaded = (_id: FormationId) => {};
  const ensureDef = async (id: FormationId): Promise<Loaded> => {
    const hit = defs.get(id);
    if (hit) return hit;
    const l = await loadFormation(id);
    rememberDef(defs, id, l);
    // Outside the frame loop: re-read only the h1 box (fonts may have moved it), then place from cache.
    if (id === "name") nameBox = nameRect();
    placeDirty = true;
    defLoaded(id);
    return l;
  };

  async function build(b: BeatInfo, detail?: number[]): Promise<Formation> {
    const { def, fallback } = await ensureDef(b.id);
    if (fallback) retry.set(b.key, (retry.get(b.key) ?? 0) + 1);
    else retry.delete(b.key);
    const focus = beatFocus(b.el);
    const group = b.el.dataset.group as BuildCtx["group"];
    const ctx: BuildCtx = { font, ...(focus ? { focus } : {}), ...(group ? { group } : {}), ...(detail ? { detail } : {}), ...(allDetail ? { full: true } : {}), ...(b.id === "name" ? { split: { sky: openShare.sky, name: openShare.name } } : {}) };
    if (b.id === "name") {
      await document.fonts.ready;
      // A height-neutral font swap leaves the cached h1 box stale.
      nameBox = nameRect();
      placeDirty = true;
    }
    if (def.data) ctx.data = await (await fetch(def.data)).arrayBuffer();
    if (def.thread !== "main" && pool.length) {
      const id = ++rid;
      const req: BuildRequest = { rid: id, id: b.id, n, ctx: { ...ctx, ...(ctx.data ? { data: ctx.data.slice(0) } : {}) } };
      try {
        return await new Promise<Formation>((res, rej) => {
          waiters.set(id, { res, rej });
          const w = idlest();
          owner.set(id, w);
          w.postMessage(req, req.ctx.data ? [req.ctx.data] : []);
        });
      } catch {
        /* the worker died or failed: build here */
      }
    }
    return def.build(n, ctx);
  }

  const byKey = new Map(beats.map((b) => [b.key, b]));
  // Acts that set `via`: the waypoint formation is built like a beat's, under one key per formation.
  const actVia = [...document.querySelectorAll<HTMLElement>("section.act")].map((s) => {
    const v = s.dataset.via;
    return v && v in FORMATIONS ? (v as FormationId) : undefined;
  });
  const viaKey = (f: FormationId) => `${f}--via`;
  const viaBeats = new Map<string, BeatInfo>();
  /** The waypoint's stand-in for the arriving beat: same place and spin, its own formation. */
  const viaBeat = (f: FormationId, to: BeatInfo): BeatInfo => {
    const k = `${viaKey(f)}:${to.index}`;
    let b = viaBeats.get(k);
    if (!b) viaBeats.set(k, (b = { ...to, id: f, key: viaKey(f), camera: undefined, actionAsk: null, el: document.createElement("div"), via: true }));
    byKey.set(b.key, b);
    return b;
  };
  // Registered even under a morph pin: the Studio can lift it, and plan() then asks for these keys.
  for (const b of beats) if (b.index && beats[b.index - 1]!.act !== b.act && actVia[b.act]) viaBeat(actVia[b.act]!, b);
  builds = new BuildCache((key) => {
    const d = /^(.*)--d([\d.]+)$/.exec(key);
    const t0 = performance.now();
    const done = (f: Formation) => {
      canvas.dataset.builtMs = `${canvas.dataset.builtMs ?? ""}${key}:${Math.round(performance.now() - t0)} `;
      return f;
    };
    return (d ? build(byKey.get(d[1]!)!, d[2]!.split(".").map(Number)) : build(byKey.get(key)!)).then(done);
  }, () => placeholder.build(n, {}));
  let active = -1;
  // Fly-by detail: variant keys wanted, shown on sides A/B ("" = the plain city), and the morph between them.
  let detailWant: string[] = [];
  let dA = "", dB = "", dWant = 0, legKey = "", legT0 = 0;
  // The fly-by's first stops are picked ahead, so one variant with all of them dense is built before arrival (owner).
  const flyBeat = beats.find((b) => b.camera === "fly");
  const flyAct = flyBeat?.el.closest<HTMLElement>("section[data-act]");
  for (const v of [probe, ...tagViews]) for (const p of ["--c1", "--c2"]) v.el.style.setProperty(p, flyAct?.style.getPropertyValue(p) ?? "");
  const flyCopy = flyBeat?.el.querySelector<HTMLElement>(".beat-copy");
  const header = document.querySelector<HTMLElement>(".site-header");
  // The route variant's key needs the city's flight spec; a plan made before it loaded never asked for it.
  defLoaded = (id) => {
    if (id === flyBeat?.id && active >= 0) plan();
  };
  let planned: Planned[] | null = null;
  let flown = false;
  // ?fly=<landmark> opens the route there, for reviewing one landmark's shots.
  let flyPin = boot.get("fly");
  const pinStop = (spec: FlightSpec, ps: Planned[]): Planned[] => {
    const lm = spec.landmarks.find((l) => l.key === flyPin);
    return lm ? [{ key: lm.key, at: lm.at, lm }, ...ps.filter((p) => p.key !== lm.key).slice(0, ps.length - 1)] : ps;
  };
  const routeKey = (): string => {
    const spec = flyBeat && defs.get(flyBeat.id)?.def.flight;
    if (!spec) return "";
    planned ??= pinStop(spec, planStops(spec, rand, spec.perRoute));
    // Full detail: the stops still plan ahead (the flight uses them), but no variant is needed.
    if (allDetail) return "";
    const idx = planned.map((c) => spec.landmarks.findIndex((l) => l.key === c.key) + 1).filter((i) => i > 0);
    return idx.length ? detailKey(flyBeat!.key, idx) : "";
  };
  /** Build key a beat shows outside a settled fly-by: the route variant for the city once it is built. */
  const entryKey = (b: BeatInfo) => {
    const rk = b.key === flyBeat?.key ? routeKey() : "";
    return rk && builds!.cpu.has(rk) ? rk : b.key;
  };
  function plan() {
    const here = Math.max(0, active);
    const act = beats[here]!.act;
    // A new route only once the city is out of sight, so its targets never change under the reader.
    if (flown && !flight && flyBeat && Math.abs(act - flyBeat.act) > 1) [planned, flown] = [null, false];
    const seen = new Set<string>();
    const keys = beats
      .filter((b) => b.act >= act - 1 && b.act <= act + 1)
      .sort((a, b) => Math.abs(a.index - here) - Math.abs(b.index - here) || a.index - b.index)
      .filter((b) => !seen.has(b.key) && !!seen.add(b.key))
      .map((b) => b.key)
      .flatMap((k) => (k === flyBeat?.key && routeKey() ? [routeKey(), k] : [k]))
      .concat(detailWant);
    // A waypoint is wanted from the act before its target, so it is built by the time the pair is on screen.
    for (const b of beats) {
      const f = actVia[b.act];
      if (f && !morphPin && b.index && beats[b.index - 1]!.act !== b.act && Math.abs(b.act - act) <= 1 && !keys.includes(viaKey(f))) keys.push(viaKey(f));
    }
    for (const [k, tries] of retry) {
      if (tries >= 2 || !builds!.cpu.has(k) || builds!.isBuilding(k)) continue;
      builds!.invalidate(k);
      slots.release(k);
    }
    builds!.plan(keys);
  }

  // The name buffer on each slot: a Studio rebuild marks only the dots whose target changed, and those land in place.
  const nameBufs = new Map<number, Formation>();
  const slots = new GpuSlots((slot, f, key, replaced) => {
    const prev = nameBufs.get(slot);
    nameBufs.delete(slot);
    if (beats.some((b) => b.id === "name" && b.key === key)) nameBufs.set(slot, f);
    engine.setFormation(slot, f, replaced && prev ? changedDots(prev, f) : undefined);
  });
  const prevRot = Array.from({ length: GPU_SLOTS }, () => new Float32Array(9));
  const deltas = Array.from({ length: GPU_SLOTS }, () => new Float32Array(9));
  const prevCells = Array.from({ length: GPU_SLOTS }, () => new Float32Array(27));
  const cellDeltas = Array.from({ length: GPU_SLOTS }, () => new Float32Array(27));
  let frameNo = 0;
  let shown: [number, number] | null = null;

  // ---- layout (resize only) ------------------------------------------------------------------
  const place: Place[] = beats.map(() => ({ off: new Float32Array(3), scale: 1, trackY: null }));
  let layoutDirty = true;
  let placeDirty = false;
  // placeBeats runs inside the frame (a formation can land mid-scroll), so it reads boxes from layout().
  const boxes = new Map<BeatInfo, { grid: DOMRect | undefined; st: DOMRect | undefined; sy: number }>();
  let sizeDirty = false;
  let nameBox: ReturnType<typeof nameRect> = null;
  let tops: number[] = [];
  let screenTops: number[] = [];
  let heights: number[] = [];
  // Top of the form-free view after Say hello; NaN when the page has none.
  let viewTop = NaN;
  let colL = 0;
  let colR = 0;
  let vw = innerWidth;
  let vh = innerHeight;
  let cw = 1;
  let ch = 1;
  let mobile = mobileMq.matches;
  let portrait = innerWidth < innerHeight;
  let k = 1;
  let lastW = innerWidth;
  let lastH = innerHeight;
  let dprCap = Math.min(devicePixelRatio, quality.maxDpr, LEVELS[level]!.dpr);
  let sizedW = 0;
  let sizedH = 0;
  let sizedDpr = 0;
  const dragRegion = new Float32Array(4);
  // On a deck only its stage turns the model; the card row below takes sideways swipes.
  const stageRegion = decks.map(() => new Float32Array(4));
  // A two-up grid takes drags over its whole box, so a model left of the copy column can be turned too.
  const gridRegion: (Float32Array | undefined)[] = beats.map(() => undefined);
  const regionNdc = new Float32Array(2);

  function nameRect(): { x: number; y: number; w: number; h: number } | null {
    if (!nameEl) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const span of nameEl.querySelectorAll("span")) {
      const range = document.createRange();
      range.selectNodeContents(span);
      const q = range.getBoundingClientRect();
      if (!q.width) continue;
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    return Number.isFinite(l) ? { x: (l + r) / 2, y: (t + b) / 2 + scrollY, w: r - l, h: b - t } : null;
  }

  // Resize only: the one place that measures the page. Everything else works from this cache.
  function layout() {
    layoutDirty = false;
    vw = innerWidth;
    vh = innerHeight;
    lastW = vw;
    lastH = vh;
    cw = canvas.clientWidth || vw;
    ch = canvas.clientHeight || vh;
    mobile = mobileMq.matches;
    portrait = vw < vh;
    canvas.dataset.layout = mobile ? "mobile" : "desktop";
    nameBox = nameRect();
    tops = beats.map((b) => boxOf(b).getBoundingClientRect().top + scrollY);
    heights = beats.map((b) => boxOf(b).getBoundingClientRect().height);
    screenTops = screens.map((sc) => tops[sc.first]!);
    const viewEl = document.getElementById("say-hello-view");
    viewTop = viewEl ? viewEl.getBoundingClientRect().top + scrollY : NaN;
    const r0 = beats[0]?.el.getBoundingClientRect();
    [colL, colR] = r0 ? [r0.left, r0.right] : [0, vw];
    for (const b of beats) {
      const deck = decks[deckOf[b.index]!];
      const st = deck?.stage.getBoundingClientRect();
      boxes.set(b, {
        grid: b.el.dataset.group ? b.el.querySelector(".two-grid")?.getBoundingClientRect() : undefined,
        st,
        // A deck's stage, measured as it sits when the deck rests at the top of the screen.
        sy: st ? st.y - deck!.el.getBoundingClientRect().y : 0,
      });
    }
    timeline.measure();
    applySize();
    refreshPairs();
  }

  function applySize() {
    sizeDirty = false;
    if (cw !== sizedW || ch !== sizedH || dprCap !== sizedDpr) {
      [sizedW, sizedH, sizedDpr] = [cw, ch, dprCap];
      engine.resize(cw, ch, dprCap);
    }
    k = engine.worldPerPx;
    placeBeats();
  }

  function placeBeats() {
    placeDirty = false;
    const copyEnd = Math.min(720, vw * 0.48);
    const region = mobile
      ? { x: vw / 2, y: vh * 0.68, w: vw - 44, h: vh * 0.5 }
      : { x: (copyEnd + vw) / 2, y: vh / 2, w: vw - copyEnd - 40, h: vh - 120 };
    dragRegion[0] = region.x - region.w / 2;
    dragRegion[1] = region.y - region.h / 2;
    dragRegion[2] = region.x + region.w / 2;
    dragRegion[3] = region.y + region.h / 2;
    regionNdc[0] = (region.x - cw / 2) / (cw / 2);
    regionNdc[1] = (ch / 2 - region.y) / (ch / 2);
    const box = nameBox;
    // Mirrors Beat.astro's data-art layouts, which only split into columns from 1024px.
    const wide = !mobile && vw >= 1024;
    const mid = (colL + colR) / 2;
    const regions = {
      right: region,
      left: wide ? { x: (colL + mid) / 2 - 16, y: vh / 2, w: mid - colL - 48, h: vh - 120 } : region,
      above: wide ? { x: mid, y: 24 + vh * 0.23, w: colR - colL, h: vh * 0.46 } : region,
    };
    for (const b of beats) {
      const def = (defs.get(b.id)?.def ?? placeholder);
      const view = beatView(b, def, portrait);
      const p = place[b.index]!;
      const { grid, st, sy } = boxes.get(b) ?? { grid: undefined, st: undefined, sy: 0 };
      if (st) stageRegion[deckOf[b.index]!]!.set([st.x, sy, st.right, sy + st.height]);
      gridRegion[b.index] = grid ? new Float32Array([grid.x, (vh - grid.height) / 2, grid.right, (vh + grid.height) / 2]) : undefined;
      const rg = grid ? { x: grid.x + grid.width / 2, y: vh / 2, w: grid.width, h: grid.height }
        : st ? { x: st.x + st.width / 2, y: sy + st.height / 2, w: st.width - 24, h: st.height - 16 }
        : regions[(b.el.dataset.art as keyof typeof regions) ?? "right"] ?? region;
      // The stand-in sphere would sit on the real h1, so it takes the side region instead.
      const anchored = b.index === 0 && b.id === "name" && defs.get("name")?.fallback === false && box;
      const w = anchored ? box.w : rg.w;
      const h = anchored ? box.h : rg.h;
      const fit = Math.min((w * k) / view.w, (h * k) / view.h);
      p.scale = anchored || grid ? fit : Math.min(fit, 1.25);
      p.off[0] = ((anchored ? box.x : rg.x) - cw / 2) * k;
      p.off[1] = (ch / 2 - (anchored ? box.y - scrollY : rg.y)) * k;
      p.trackY = anchored ? box.y : null;
    }
  }

  let pairsFull: Float32Array[][] = [];
  let pairsDim: Float32Array[][] = [];
  function refreshPairs() {
    pairsFull = pairsFor(palette, actColors);
    pairsDim = pairsFull.map((pair) => pair.map((c) => c.map((v) => v * MOBILE_DIM)));
    altCache = null;
  }

  // ---- quality ---------------------------------------------------------------------------
  // Measured from the first frame: whatever renders first (intro, name) tunes as well as the fly-by.
  const frameMs: number[] = [];
  const gpuMs: number[] = [];
  const ladder = new Ladder(level, quality.top);
  function pushFrame(ms: number, gpu = -1) {
    if (gpu >= 0) {
      gpuMs.push(gpu);
      if (gpuMs.length > 240) gpuMs.shift();
    }
    // A hidden-tab or stall gap restarts the fast window, so the time before it can't vouch for after.
    if (ms >= 250) frameMs.length = 0;
    if (!(ms > 0 && ms < 250)) return;
    frameMs.push(ms);
    if (frameMs.length > 480) frameMs.shift();
  }
  let refreshMs = 0;
  let lastCheck = 0;
  const showQuality = () => {
    const q = `${quality.size}:${level}`;
    if (canvas.dataset.quality !== q) canvas.dataset.quality = q;
    canvas.dataset.level = String(level);
  };
  const learn = learnedWriter(quality, store, renderer);
  const remember = (size: Size, lvl: number, cap: Size) => learn({ size, level: lvl, cap });
  engine.setFraction(LEVELS[level]!.frac);
  showQuality();
  canvas.dataset.sim = engine.simulated ? "gpu" : "static";
  canvas.dataset.renderer = software ? "software" : "hardware";
  canvas.dataset.engine = remote ? "worker" : "main";
  let levelPin = levelOf(boot.get("level"));
  /** Puts the engine at a ladder level now: its share of dots and resolution. */
  function applyLevel(l: number) {
    level = l;
    frameMs.length = 0;
    gpuMs.length = 0;
    const L = LEVELS[level]!;
    engine.setFraction(L.frac);
    const dpr = Math.min(devicePixelRatio, quality.maxDpr, L.dpr);
    if (dpr !== dprCap) {
      dprCap = dpr;
      sizeDirty = true;
    }
    showQuality();
  }
  if (levelPin !== null) applyLevel(levelPin);
  function adapt(now: number) {
    // A held level is a review choice, so it is neither stepped nor remembered.
    if (levelPin !== null || now - lastCheck < 500) return;
    lastCheck = now;
    if (frameMs.length >= 60) {
      const p10 = [...frameMs].sort((a, b) => a - b)[Math.floor(frameMs.length * 0.1)]!;
      refreshMs = refreshMs ? Math.min(refreshMs, p10) : p10;
    }
    const step: Step = ladder.step(frameMs, gpuMs, refreshMs || 1000 / 60);
    if (!step) return;
    const size = quality.size;
    // Above the allocation means rebuilding every formation and the sim state: next load only.
    if (step === "grow") {
      if (size < quality.maxSize) remember(sizeUp(size), GROW_LEVEL, quality.maxSize);
      return;
    }
    if (step === "shrink") {
      if (size > 192) remember(sizeDown(size), LEVELS.length - 1, sizeDown(size));
      return;
    }
    remember(size, ladder.level, quality.maxSize);
    applyLevel(ladder.level);
  }

  // ---- timeline ----------------------------------------------------------------------------
  const sections = [...document.querySelectorAll<HTMLElement>("section.act")];
  const timeline = createMarker(
    document.querySelector<HTMLElement>("nav.timeline"),
    sections.map((a) => a.id),
    beats.map((b) => ({ act: b.act, anchor: b.el.id || sections[b.act]!.id, el: b.el })),
  );
  const { mark } = timeline;

  // ---- scroll and jumps --------------------------------------------------------------------
  let pageHook: ((d: VirtualScrollData) => boolean) | null = null;
  lenis = new Lenis({ autoRaf: false, lerp: 0.12, virtualScroll: (d) => pageHook?.(d) ?? true });
  pageHook = createPager(
    lenis,
    () =>
      pagerStops(
        [...tops.map((top, i) => ({ top: i ? top : 0, height: heights[i]! })), ...(Number.isFinite(viewTop) ? [{ top: viewTop, height: vh }] : [])],
        vh,
        lenis!.limit,
      ),
    listeners.signal,
  ).virtualScroll;
  on(document, "click", (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>("nav.timeline a[href^='#'], article.beat a[href^='#'], .view-only a[href^='#'], .site-header a[href^='#']");
    const target = a && a.hash.length > 1 ? document.getElementById(decodeURIComponent(a.hash.slice(1))) : null;
    if (!a || !target) return;
    e.preventDefault();
    if (a.hash !== location.hash) history.pushState(null, "", a.hash);
    goTo(target, !!a.closest("nav.timeline"));
  });
  /** Scrolls to a beat as a link to it would: neighbours scroll, far ones cut under a fade while the dots morph. */
  function goTo(target: HTMLElement, seq: boolean) {
    let y = target.getBoundingClientRect().top + scrollY;
    const card = beats.findIndex((b) => b.el === target && deckOf[b.index]! >= 0);
    if (card >= 0) {
      decks[deckOf[card]!]!.show(card - screens.find((sc) => sc.deck === deckOf[card])!.first, true);
      y = tops[card]!;
    }
    const land = () => {
      if (!target.hasAttribute("tabindex") && !target.matches("a, button, input, textarea, select, summary")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    };
    const to = nearAt(y);
    // The landing rests at the page top like the pager's first stop; its anchor sits a nav-height lower.
    if (to === 0) y = 0;
    // Neighbours still scroll; a far jump would flick every formation in between past (owner), so it cuts instead.
    stopReveal();
    if (Math.abs(to - active) <= 1) {
      if (jump?.seq) jump.seq = false;
      main.style.opacity = "1";
      lenis!.scrollTo(y, { duration: jumpDuration(y - scrollY, innerHeight), easing: easeInOutExpo, onComplete: land });
      return;
    }
    const from = jump && jump.t0 !== null && clock - jump.t0 > jumpS() / 2 ? jump.to : jump?.from ?? beats[active]!;
    jump = { from, to: beats[to]!, t0: null, asked: clock, fromY: from === jump?.to ? scrollY : jump?.fromY ?? scrollY,
      seq,
      // What is on screen now; leaving the city drops its variants from the plan before the morph starts.
      fromKey: from === beats[active] && shown ? slots.keys[shown[frame.morph > 0.5 ? 1 : 0]] ?? null : null,
    };
    builds!.prioritize(beats[to]!.key);
    main.style.transition = `opacity ${JUMP_FADE_S}s ease`;
    main.style.opacity = "0";
    clearTimeout(jumpTimer);
    jumpTimer = window.setTimeout(() => {
      lenis!.scrollTo(y, { immediate: true, force: true });
      land();
      if (!jump?.seq) main.style.opacity = "1";
      // The reveal overlaps the morph unless `calm` asks for it after.
      else if (jumpMode !== "calm") void revealCopy(jump!.to);
    }, JUMP_FADE_S * 1000);
  }
  // Keyboard focus in a far beat jumps there instantly; a running smooth scroll would drag it away.
  on(main, "focusin", () => {
    if (lenis!.isScrolling) lenis!.scrollTo(scrollY, { immediate: true, force: true });
  });
  on(window, "resize", () => {
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < HEIGHT_ONLY_PX) return;
    layoutDirty = true;
  });
  ro = new ResizeObserver(() => (layoutDirty = true));
  ro.observe(main);
  on(document, "visibilitychange", () => {
    last = performance.now();
  });

  // ---- pointer ---------------------------------------------------------------------------
  let rawX = 0;
  let rawY = 0;
  let hasPointer = false;
  let mouseWant = 0;
  let lastMove = 0;
  let mouseOn = 0;
  const mouse = new Float32Array([99, 99, 0]);
  const mouseVel = new Float32Array(3);
  const drags: DragState[] = beats.map(() => ({ yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 }));
  // Two-up beats: each model's own drag on top of the shared spin; `grab` is the model the gesture started on.
  const cellDrags: DragState[][] = beats.map(() => restCells());
  let grab = -1;
  const stepped = beats.map(() => 0);
  // Yaw taken back from the idle spin while phone tilt steers, so the spin resumes where it paused.
  const spinHeld = beats.map(() => 0);
  // Each beat's own spin clock runs only while it is in view and resets off screen, so every arrival faces front (owner).
  const spinT = beats.map(() => 0);
  // Beats the last frame drew on a side: a style or jump still plays them after the scroll pair moves on.
  let onSides: number[] = [];
  const turn = (v: View, idx: number) => (v.swing ? Math.sin(spinT[idx]! * 0.22) * v.swing : v.spin * spinT[idx]! + spinHeld[idx]!) + drags[idx]!.yaw;
  let yawShownAt = 0;
  canvas.dataset.yaw = "0";
  let dragSignal = true;
  const input = createInput({
    signal: listeners.signal,
    canDrag: () => dragOn(active),
    onUse: () => dragSignal && ((dragSignal = false), document.dispatchEvent(new Event("story:drag"))),
    inRegion: (x, y) => {
      const r = stageRegion[deckOf[active] ?? -1] ?? gridRegion[active] ?? dragRegion;
      return x >= r[0]! && x <= r[2]! && y >= r[1]! && y <= r[3]!;
    },
    onStart: (x, y) => {
      const b = beats[active], p = place[active];
      if (!b || !p) return;
      const [gx, gy] = gridPoint(x, y, cw, ch, k, p.off[0]! + cam.panX, p.off[1]! + cam.panY, p.scale * cam.zoom);
      grab = cellAt(gx, gy, cellPivots(groupOf(b.el)));
    },
  });
  const phone = createTilt({ allowed: () => matchMedia("(pointer: coarse)").matches && !reduceMq.matches });
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      mouseWant = 0;
      return;
    }
    rawX = e.clientX;
    rawY = e.clientY;
    mouseWant = 1;
    lastMove = performance.now();
  };
  on(window, "pointermove", onPointer, { passive: true });
  on(document, "pointerleave", () => (mouseWant = 0));

  // ---- frame state, allocated once ---------------------------------------------------------
  const cam = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0, panZ: 0, dim: 0, pivot: [0, 0, 0] as [number, number, number], orbit: 0 };
  const offA = new Float32Array(3);
  const offB = new Float32Array(3);
  const mkSide = (off: Float32Array): Side => ({
    index: 0, rot: new Float32Array(9), delta: IDENTITY3, off, scale: 1, draw: 0, cells: new Float32Array(27),
    c0: new Float32Array(3), c1: new Float32Array(3),
  });
  const draw = beats.map(() => 0);
  const sideA = mkSide(offA);
  const sideB = mkSide(offB);
  let introPin = boot.get("intro");
  let introPick: IntroPick = pickIntro({ pin: introPin, month: seeded ? 5 : new Date().getMonth(), rand });
  // Draw lays 85 buildings a few at a time, so it needs Santa's length.
  let introS = INTRO_LEN[introPick.name] ?? INTRO_S;
  // Frame time the intro started; the Studio replays it by moving this.
  let introT0 = 0;
  canvas.dataset.intro = introPick.name;
  const frame: FrameInput = {
    a: sideA, b: sideB, morph: 0, time: 0, dt: 0, intro: 0, introKind: introPick.kind, introSide: introPick.side, mouse, mouseVel, mouseOn: 0,
    yaw: 0, pitch: 0, hot: HOT, beat: 0, dispersion: 0, alt: DEFAULT_ALT, pulse: 0,
  };
  let altCache: Float32Array | null = null;
  let activeDef = placeholder;

  // ---- timeline jump: the dots morph straight from the beat left to the one picked while the copy cuts under a fade ----
  let jump: { from: BeatInfo; to: BeatInfo; t0: number | null; asked: number; fromY: number; seq: boolean; fromKey: string | null } | null = null;

  let jumpTimer = 0;
  let jumpMode: "fast" | "calm" | "cut" = "fast";
  const jumpS = () => (jumpMode === "calm" ? JUMP_S : jumpMode === "cut" ? JUMP_CUT_S : JUMP_FAST_S);
  let stylePair = "";
  let styleK = Math.floor(rand() * ROTATION.length);
  let styleN = 0;
  let styleM = 0;
  // A via pair plays on its own clock too: viaM chases the pager's progress, viaPair is the pair it belongs to.
  let viaM = 0;
  let viaPair = "";
  // The end a style set off from; a printer heading back to it prints that beat instead (style 5).
  let styleFrom = 0;
  let styled: { a: BeatInfo; b: BeatInfo; ya: number; yb: number; e: number } | null = null;
  let reveal: AbortController | null = null;
  const stopReveal = () => {
    reveal?.abort();
    reveal = null;
    delete root.dataset.reveal;
  };
  // Timeline picks only (owner): after the morph the spine draws in, then the copy types in.
  const revealCopy = async (b: BeatInfo) => {
    stopReveal();
    const ctl = (reveal = new AbortController());
    for (const t of ["wheel", "touchmove", "keydown"]) addEventListener(t, stopReveal, { once: true, signal: ctl.signal });
    root.dataset.reveal = "line";
    const drawn = new Promise<void>((done) => {
      const detail = { done, signal: ctl.signal, handled: false };
      if (!reduceMq.matches) document.dispatchEvent(new CustomEvent("spine:draw", { detail }));
      if (!detail.handled) done();
    });
    main.style.transition = "none";
    main.style.opacity = "1";
    await drawn;
    if (ctl.signal.aborted) return;
    // The landing and Say hello fade in instead: typing a name or a form reads as awkward (owner).
    const plain = b.act === 0 || b.act === sections.length - 1;
    root.dataset.reveal = plain ? "show" : "type";
    const copy = b.el.querySelector<HTMLElement>(".beat-copy");
    if (plain) await new Promise((r) => setTimeout(r, 450));
    else if (copy && !reduceMq.matches) await typeIn(copy, ctl.signal);
    if (reveal === ctl) stopReveal();
  };
  /** Frame time, for input handlers. */
  let clock = 0;

  // ---- flight: a free camera blended over the preset one ------------------------------------
  let flight: Flight | null = null;
  let flightKey = "";
  let flyT0 = 0;
  let flyW = 0;
  let eggHere = "";
  // The tappable helicopter this frame, in viewport CSS px; null off the fly-by or off screen.
  let heliNow: HeliHit | null = null;
  let heliBeat = false;
  const heliPt = new Float32Array(2), heliPt2 = new Float32Array(2);
  let eyeShownAt = 0;
  let lensK = 1;
  // Hovering the helicopter slows the route camera and the craft together, so a click lands where it was aimed.
  let hoverK = 1;
  // The player is the helicopter while hand-flown: it fades out, its clock stops, and it fades back in on the loop.
  // A random point on the lap per load; heliPose is periodic, so any t is valid.
  let heliT = rand() * 600;
  let heliP: HeliPose = heliPose({ e: 0, n: 0, a: 1, b: 1, h: 0, lap: 1 }, 0);
  const heliF = { at: [0, 0, 0] as V3, yaw: 0, bank: 0, tilt: 0, vis: 1, boom: 0 };
  // Other pilots: sky-net is a lazy chunk, fetched the first time a heli beat shows.
  let skyAsked = false;
  const peerF: PeerDraw[] = Array.from({ length: SKY_COPIES }, () => ({ at: [0, 0, 0] as V3, yaw: 0, bank: 0, tilt: 0, vis: 0, boom: 0 }));
  const peersOut: (PeerDraw | null)[] = Array.from({ length: SKY_COPIES }, () => null);
  let skyTag = "";
  let peersTag = "";

  // ---- fireworks: shows on the wall clock; ?fireworks= forces one from when the tour starts ----
  const fwWall0 = Date.now() / 1000;
  let fwForce = boot.get("fireworks");
  let fwInstant = false;
  let fwClock: ShowClock = { anchor: 0 };
  let fwShow: ShowState = showAt(fwWall0, fwClock);
  const fwBuf = new Float32Array(FW_SLOTS * FW_STRIDE);
  // Set once a flight has booked its watch: shells never stop, so only a finale is worth the camera.
  let fwBooked = NaN;
  function fireworksFrame(time: number) {
    fwShow = showAt(fwWall0 + time, fwClock);
    const live = fwShow.phase !== "idle" && fwShow.phase !== "soon";
    if (live) packSlots(fwShow.script, fwShow.t, fwBuf);
    if (canvas.dataset.fireworks !== fwShow.phase) canvas.dataset.fireworks = fwShow.phase;
    return live ? fwBuf : undefined;
  }
  /** Sets the show clock from fwForce at frame time `time`: forced (fireworks.ts), off, or back on the wall clock. */
  function fireworksForce(time: number, instant = false) {
    const now = fwWall0 + time;
    fwClock = fwForce === "off" ? { anchor: now, off: true } : (forcedClock(fwForce, now, instant ? 0 : SHOW_LEAD_S) ?? { anchor: 0 });
    fwShow = showAt(now, fwClock);
    fwBooked = NaN;
    // Debug picks start at once, so the camera cuts to the vantage rather than flying there.
    if (instant && flight && fwForce !== "off" && fwShow.phase !== "idle" && !pilot.engaged() && cutToWatch(flight, time - flyT0, time - flyT0 + fwShow.end - fwShow.t + 1)) fwBooked = fwShow.n;
  }
  /** Books the watch on the first finale a flight meets (a forced show, from its start); never under the pilot. */
  function fireworksBook(f: Flight, ft: number) {
    if (pilot.engaged() || !Number.isNaN(fwBooked) || fwShow.phase === "idle") return;
    const from = fwForce && fwForce !== "off" ? -Infinity : FINALE_AT - SHOW_LEAD_S;
    if (fwShow.t < from || fwShow.t >= CODA_AT) return;
    fwBooked = fwShow.n;
    bookWatch(f, ft, ft + fwShow.end - fwShow.t + 1);
  }
  const fly: FlyView = { view: new Float32Array(16), lens: new Float32Array(2), ref: CAM_Z, fog: 1, near: 0.25, gain: 1, maxPoint: 64, w: 0 };
  const eyeL: V3 = [0, 0, 0];
  const aimL: V3 = [0, 0, 0];
  const heliW: V3 = [0, 0, 0];
  const heliL: V3 = [0, 0, 0];
  const dM: V3 = [0, 0, 0];
  const v3: V3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const toWorld = (s: Side, p: V3, o: V3, scale: number) => {
    for (let i = 0; i < 3; i++) o[i] = (s.rot[i]! * p[0] + s.rot[3 + i]! * p[1] + s.rot[6 + i]! * p[2]) * scale + s.off[i]!;
  };
  const toLocal = (s: Side, p: V3): V3 => {
    const d = [p[0] - s.off[0]!, p[1] - s.off[1]!, p[2] - s.off[2]!];
    return [0, 1, 2].map((c) => (s.rot[c * 3]! * d[0]! + s.rot[c * 3 + 1]! * d[1]! + s.rot[c * 3 + 2]! * d[2]!) / s.scale) as V3;
  };
  /** The yaw/pitch camera as eye, aim and up: the eye sits CAM_Z back along the view's +z row. */
  function presetPose(eye: V3, aim: V3, up: V3) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cx = Math.cos(cam.pitch), sx = Math.sin(cam.pitch);
    eye[0] = -cx * sy * CAM_Z; eye[1] = sx * CAM_Z; eye[2] = cx * cy * CAM_Z;
    aim[0] = aim[1] = aim[2] = 0;
    up[0] = sx * sy; up[1] = cx; up[2] = -sx * cy;
  }
  function flyFrame(want: Side | null, shownFly: Side | null, time: number, dt: number): FlyView | undefined {
    flyW += ((want ? 1 : 0) - flyW) * damp(want ? 1.6 : 2, dt);
    const s = want ?? shownFly;
    if (!s || flyW < 0.002) {
      flyW = 0;
      heliNow = null;
      hideTags();
      pilot.park();
      if (flight) {
        flight = null;
        plan();
      }
      return undefined;
    }
    const [eP, aP, uP, eF, aF] = v3 as [V3, V3, V3, V3, V3];
    presetPose(eP, aP, uP);
    if (!flight) {
      // Enter from wherever the preset camera is, aimed at the formation's centre so the lens shift lines up.
      routeKey();
      flight = startFlight(activeDef.flight!, toLocal(s, eP), [0, 0, 0], rand, planned ?? []);
      flown = true;
      flyT0 = time;
      fwBooked = NaN;
      if (fwForce && !fwClock.anchor) fireworksForce(time, fwInstant);
    }
    hoverK += ((pilot.hovering() ? 0.12 : 1) - hoverK) * damp(8, dt);
    if (!pilot.engaged()) flyT0 += dt * (1 - hoverK);
    fireworksBook(flight, time - flyT0);
    let pull = flightPose(flight, time - flyT0, eyeL, aimL);
    if (pilot.pose(dt, activeDef.flight?.metres, eyeL, aimL)) pull = 0;
    stripK += (stripTarget() - stripK) * damp(4, dt);
    backK += (backTarget() - backK) * damp(4, dt);
    const back = backK;
    const eyeBack = 1 + (back - 1) * pull;
    for (let c = 0; c < 3; c++) eyeL[c] = aimL[c]! + (eyeL[c]! - aimL[c]!) * eyeBack;
    pilot.follow(dt, activeDef.flight?.metres, eyeL, aimL);
    const route = flight.route.join(",");
    if (canvas.dataset.flight !== route) canvas.dataset.flight = route;
    // Throttled like data-yaw, and `?pilot` only: lets a headless run see a hand-flown camera move.
    if (pilot.dev && pilot.engaged() && time - eyeShownAt > 0.1) {
      eyeShownAt = time;
      canvas.dataset.eye = eyeL.map((c) => c.toFixed(3)).join(",");
      canvas.dataset.aim = aimL.map((c) => c.toFixed(3)).join(",");
      canvas.dataset.heliAt = heliF.at.map((c) => c.toFixed(3)).join(",");
    }
    const st = flightStop(flight, time - flyT0);
    const shot = st ? `${st.key}:${st.pass}${st.from ?? ""}` : "";
    if (canvas.dataset.shot !== shot) canvas.dataset.shot = shot;
    toWorld(s, eyeL, eF, s.scale);
    toWorld(s, aimL, aF, s.scale);
    const w = smooth(flyW);
    for (let i = 0; i < 3; i++) {
      eP[i] = eP[i]! + (eF[i]! - eP[i]!) * w;
      aP[i] = aP[i]! + (aF[i]! - aP[i]!) * w;
      // Formation up is the rotation's y column, so the horizon stays level with the city.
      uP[i] = uP[i]! + (s.rot[3 + i]! - uP[i]!) * w;
    }
    const bank = pilot.roll() * w;
    if (bank) {
      // Rodrigues about the view direction; negative so a positive roll leans right.
      let dx = aP[0]! - eP[0]!, dy = aP[1]! - eP[1]!, dz = aP[2]! - eP[2]!;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      const th = -bank * DEG, cs = Math.cos(th), sn = Math.sin(th);
      const ux = uP[0]!, uy = uP[1]!, uz = uP[2]!;
      const dot = dx * ux + dy * uy + dz * uz;
      uP[0] = ux * cs + (dy * uz - dz * uy) * sn + dx * dot * (1 - cs);
      uP[1] = uy * cs + (dz * ux - dx * uz) * sn + dy * dot * (1 - cs);
      uP[2] = uz * cs + (dx * uy - dy * ux) * sn + dz * dot * (1 - cs);
    }
    lookAt(fly.view, eP, aP, uP);
    heliNow = flyW > 0.5 && heliF.vis > 0.5 ? heliOnScreen(s) : null;
    // A piloted shot is framed by hand, so no shift toward the art's region.
    // The form-free view has no copy to dodge, so the city slides to centre as it scrolls in.
    const free = Number.isFinite(viewTop) ? clamp01((scrollY - (viewTop - vh)) / vh) : 0;
    lensK += ((pilot.engaged() ? 0 : 1) - lensK) * damp(4, dt);
    const shift = lensK * w * (1 - smooth(free));
    fly.lens[0] = stripLens(0, stripK) * shift;
    fly.lens[1] = stripLens(1, stripK) * shift;
    // Fog and point size follow the pull-back, so the far city stays lit and its dots stay visible.
    fly.ref = CAM_Z + (FLY_REF * Math.sqrt(back) * s.scale - CAM_Z) * w;
    fly.fog = 1 + (FLY_FOG * back * s.scale - 1) * w;
    fly.near = 0.25 + (FLY_NEAR * s.scale - 0.25) * w;
    // Phones also dim art behind copy; pulled back, the city needs the extra light to read.
    fly.gain = 1 + w * (portrait ? 2.2 : 1);
    fly.maxPoint = 64 - 57 * w;
    fly.w = w;
    tourBanner(s, !!want, time - flyT0);
    return fly;
  }

  // ---- tour tags: every named landmark in view gets its survey tag, kept clear of each other and the page --------
  // Per frame: project each landmark's anchors, declutter by importance, then let each landmark's tag life open or close.
  const footPx = new Float32Array(2);
  const ptW: V3 = [0, 0, 0];
  /** Planning margin (px) inside the live bounds: a tag opens only well inside, and may drift to the edge before it closes. */
  const PLAN_INSET = 8;
  const DESK: Metrics = { post: 46, run: 44, rise: 40, lead: 36 };
  const PHONE: Metrics = { post: 34, run: 30, rise: 30, lead: 26 };
  const UI_SEL = ".site-header, nav.timeline, .studio-tab, .studio-sheet, .cheat-btn, .see, .pilot-names, .pilot-keys, .pilot-touch button, .pilot-touch [aria-label^='Move stick']";
  const NO_BOUNDS: Bounds = { l: -1e5, t: -1e5, r: 1e5, b: 1e5 };
  let bounds: Bounds = NO_BOUNDS;
  let boundsAt = -Infinity;
  let tagsAll = false;
  let stripK = 0;
  let backK = portrait ? FLY_BACK_PORTRAIT : 1;
  /** Phones keep their fixed pull-back; wider screens ease from 1 (free side 600 px) to FLY_BACK_TIGHT (80 px). */
  const backTarget = () => {
    const base = portrait ? FLY_BACK_PORTRAIT : 1;
    const m = Math.min(bounds.r - bounds.l, bounds.b - bounds.t);
    if (mobile || m > 1e4) return base;
    return Math.max(base, 1 + (FLY_BACK_TIGHT - 1) * Math.pow(Math.min(1, Math.max(0, (600 - m) / 520)), 1.6));
  };
  /** 1 when the copy is stacked and the free strip under it is under ~200 px tall, easing out to 0 by 260. */
  const stripTarget = () => (bounds.l < cw * 0.25 && bounds.b - bounds.t < 260 && bounds.b > bounds.t ? Math.min(1, (260 - (bounds.b - bounds.t)) / 60) : 0);
  /** Lens axis i: the art's region, easing to the strip's centre as stripK rises. */
  const stripLens = (i: 0 | 1, k: number) => {
    const to = i ? (ch / 2 - (bounds.t + bounds.b) / 2) / (ch / 2) : ((bounds.l + bounds.r) / 2 - cw / 2) / (cw / 2);
    return regionNdc[i]! + (to - regionNdc[i]!) * k;
  };
  type Label = NonNullable<FlightSpec["landmarks"][number]["label"]>;
  interface Proj { n: number; x: Float32Array; y: Float32Array; on: Uint8Array; seen: Uint8Array }
  interface Live { life: Life; view: BannerView | null; tag: Tag | null; anchor: Anchor; k: number }
  const lives = new Map<string, Live>();
  const projs = new Map<string, Proj>();
  const anchorsOf = new Map<string, Anchor[]>();
  const spare: BannerView[] = [...tagViews];
  let uiEls: HTMLElement[] = [];
  let uiAt = -Infinity;
  let seenAt = -Infinity;
  let bookedFor: Flight | null = null;
  const tmp = { x: 0, y: 0 };
  const hideTags = () => {
    for (const l of lives.values()) {
      if (!l.view) continue;
      l.view.hide();
      spare.push(l.view);
    }
    lives.clear();
  };
  /** Viewport minus the header and the fly beat's copy: beside it on desktop columns, below it when stacked. */
  function bannerBounds(full = false): Bounds {
    const b = { l: 16, t: 16, r: cw - 16, b: ch - 64 };
    const hd = header?.getBoundingClientRect();
    if (hd && hd.bottom > 0) b.t = Math.max(b.t, hd.bottom + 8);
    const c = full ? null : flyCopy?.getBoundingClientRect();
    if (c && c.width && c.bottom > b.t && c.top < b.b) {
      if (c.right < cw * 0.62) b.l = Math.max(b.l, c.right + 24);
      else b.t = Math.max(b.t, c.bottom + 12);
    }
    return b;
  }
  const peek = { eye: [0, 0, 0] as V3, aim: [0, 0, 0] as V3, eyeW: [0, 0, 0] as V3, aimW: [0, 0, 0] as V3, up: [0, 0, 0] as V3, view: new Float32Array(16) };
  /** The camera the route will have at flight time t (portrait pull-back and side included), left in `peek`. */
  function peekAt(s: Side, t: number) {
    const pull = flightPoseAhead(flight!, t, peek.eye, peek.aim);
    const eb = 1 + (backK - 1) * pull;
    for (let c = 0; c < 3; c++) {
      peek.eye[c] = peek.aim[c]! + (peek.eye[c]! - peek.aim[c]!) * eb;
      peek.up[c] = s.rot[3 + c]!;
    }
    toWorld(s, peek.eye, peek.eyeW, s.scale);
    toWorld(s, peek.aim, peek.aimW, s.scale);
    lookAt(peek.view, peek.eyeW, peek.aimW, peek.up);
  }
  /** Whether anchor `a` of `label` still lays a fitting tag `dt` s on, along the planned route. */
  function holdsAt(s: Side, label: Label, o: Opt, b: Bounds, size: { w: number; h: number }, t: number, dt: number): boolean {
    peekAt(s, t + dt);
    const p = o.anchor.at < 0 ? label.top : label.body[o.anchor.at]!;
    toWorld(s, p, ptW, s.scale);
    if (!projectView(peek.view, fly.lens, cw, ch, FOV, ptW, footPx)) return false;
    if (faded(Math.hypot(peek.eye[0] - p[0], peek.eye[1] - p[1], peek.eye[2] - p[2]) * s.scale, fly.near)) return false;
    return fits(layTag(o.anchor, { x: footPx[0]!, y: footPx[1]! }, size, stacked(mobile ? PHONE : DESK, o.k), b), b);
  }
  function projFor(key: string, label: Label): Proj {
    let p = projs.get(key);
    if (!p) {
      const n = label.body.length + 1;
      projs.set(key, (p = { n, x: new Float32Array(n), y: new Float32Array(n), on: new Uint8Array(n), seen: new Uint8Array(n) }));
    }
    return p;
  }
  function tourBanner(s: Side, on: boolean, t: number) {
    const spec = activeDef.flight;
    if (!flight || !spec) return;
    if (flight !== bookedFor) {
      hideTags();
      bookedFor = flight;
    }
    // The camera's strip lens and pull-back read these bounds, active or not.
    if (t - boundsAt > 0.25 || t < boundsAt) {
      boundsAt = t;
      bounds = bannerBounds();
    }
    if (t - uiAt > 0.5 || t < uiAt) {
      uiAt = t;
      uiEls = [...document.querySelectorAll<HTMLElement>(UI_SEL)];
    }
    const piloted = pilot.engaged();
    // The visitor's "Building names" switch: every landmark in view, always; the tour's presented-stop logic is off.
    const all = pilot.names();
    const presented = all ? undefined : flightStop(flight, t)?.key;
    const arrived = arrivedAtFirst(flight.stops[0]?.t0, t);
    if (probe.el.dataset.t !== t.toFixed(1)) probe.el.dataset.t = t.toFixed(1);
    const arrivedStr = arrived ? "1" : "0";
    if (probe.el.dataset.arrived !== arrivedStr) probe.el.dataset.arrived = arrivedStr;
    // Piloting frames the city by hand; the tour's names would label whatever the player isn't looking at.
    if (!(flyW > 0.6 && (all || (on && !piloted && arrived && presented !== spec.watch?.key)))) {
      if (lives.size) hideTags();
      return;
    }
    if (all !== tagsAll) {
      hideTags();
      tagsAll = all;
    }
    const reduce = reduceMq.matches, near = fly.near, m = mobile ? PHONE : DESK;
    const lb = bannerBounds(all);
    const plan = { l: lb.l + PLAN_INSET, t: lb.t + PLAN_INSET, r: lb.r - PLAN_INSET, b: lb.b - PLAN_INSET };
    const sample = t - seenAt > 0.1 || t < seenAt;
    if (sample) seenAt = t;
    const solids = spec.screens ?? spec.solids ?? [];
    const items: Item<Opt>[] = [];
    const rects: Bounds[] = [];
    for (const lm of spec.landmarks) {
      const label = lm.label;
      if (!label) continue;
      const cur = lives.get(lm.key);
      if (cur?.life.st === "closing") {
        if (cur.tag) rects.push(...shapes(cur.tag));
        continue;
      }
      const pr = projFor(lm.key, label);
      let any = false;
      for (let i = 0; i < pr.n; i++) {
        const p = i ? label.body[i - 1]! : label.top;
        toWorld(s, p, ptW, s.scale);
        const ok = projectView(fly.view, fly.lens, cw, ch, FOV, ptW, footPx) && !faded(Math.hypot(eyeL[0] - p[0], eyeL[1] - p[1], eyeL[2] - p[2]) * s.scale, near);
        pr.on[i] = ok ? 1 : 0;
        pr.x[i] = footPx[0]!;
        pr.y[i] = footPx[1]!;
        if (ok && footPx[0]! > -40 && footPx[0]! < cw + 40 && footPx[1]! > -40 && footPx[1]! < ch + 40) {
          any = true;
          if (sample) pr.seen[i] = occluded(eyeL, p, solids) ? 0 : 1;
        }
      }
      if (!any) continue;
      const open = cur?.life.st === "open";
      // The box goes away from the copy: right of a desktop column; on phones toward the roomier side.
      const away: 1 | -1 = lb.l < cw * 0.25 && pr.x[0]! > cw / 2 ? -1 : 1;
      const ak = `${lm.key}${away}`;
      let anchors = anchorsOf.get(ak);
      if (!anchors) anchorsOf.set(ak, (anchors = candidates(label.body.length, away)));
      const list = anchors;
      const size = probe.size(label.name, label.sub);
      const sticky = open ? { anchor: cur.anchor, k: cur.k } : undefined;
      items.push({
        key: lm.key,
        tier: tierOf(cur?.life, lm.key === presented, t),
        dist: Math.hypot(eyeL[0] - lm.at[0], eyeL[1] - lm.at[1], eyeL[2] - lm.at[2]),
        stale: open ? cur.tag : undefined,
        options: () =>
          tagOptions({
            anchors: list,
            foot: (at) => (pr.on[at + 1] ? ((tmp.x = pr.x[at + 1]!), (tmp.y = pr.y[at + 1]!), tmp) : null),
            seen: (at) => pr.seen[at + 1] === 1,
            size,
            m,
            b: open ? lb : plan,
            sticky,
            hidden: open || lm.key === presented,
            wide: lm.key === presented ? { ...lb, r: Math.min(cw - 8, lb.r + 24), b: Math.min(ch - 8, lb.b + 24) } : undefined,
          }),
      });
    }
    for (const e of uiEls) {
      const r = e.getBoundingClientRect();
      if (r.width && r.height && r.right > 0 && r.left < cw && r.bottom > 0 && r.top < ch) rects.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    const placed = declutter(items, all ? NAMES_CAP : tagCap(cw), rects);
    let shownN = 0;
    for (const lm of spec.landmarks) {
      const label = lm.label;
      if (!label) continue;
      const cur = lives.get(lm.key), got = placed.get(lm.key);
      const seen = !!got && projs.get(lm.key)!.seen[got.anchor.at + 1] === 1;
      let cut = false;
      if (!got && cur?.life.st === "open") cut = mustCut(cur.tag, placed.values());
      const lead = !all && lm.key === presented;
      const ready = !all && !lead && !!got && (!cur || cur.life.st === "pending") && t - (cur?.life.at ?? t) >= TAGS.enter;
      const lasts = !ready || keeps((dt) => holdsAt(s, label, got!, lb, probe.size(label.name, label.sub), t, dt));
      let life = cut ? undefined : step(cur?.life, got ? (cur?.life.st === "open" && !seen && !lead ? "soft" : lasts ? "yes" : "wait") : "no", t, reduce, all ? 0 : lead ? 0.1 : TAGS.enter);
      if (!life) {
        if (cur?.view) {
          cur.view.hide();
          spare.push(cur.view);
        }
        lives.delete(lm.key);
        continue;
      }
      const e: Live = cur ?? { life, view: null, tag: null, anchor: got?.anchor ?? { kind: "t", at: -1, dir: 1 }, k: 0 };
      if (got) [e.tag, e.anchor, e.k] = [got.tag, got.anchor, got.k];
      if (life.st === "open" && !e.view) {
        e.view = spare.pop() ?? null;
        if (!e.view) life = { ...life, st: "pending" };
      }
      e.life = life;
      lives.set(lm.key, e);
      const ph = e.view && e.tag ? lifePhase(life, t, reduce) : null;
      if (e.view && e.tag && ph) {
        e.view.show(lm.key, label.name, label.sub, ph, e.tag, lm.key === presented);
        shownN++;
      } else if (e.view) {
        e.view.hide();
      }
    }
    if (probe.el.dataset.tags !== String(shownN)) probe.el.dataset.tags = String(shownN);
  }

  /** The helicopter through the beat's preset camera (the overview), where the fly view is not in use. */
  function heliOnPreset(): HeliHit | null {
    const spec = activeDef.flight?.heli, m = activeDef.flight?.metres, sm = screenMap();
    if (!spec || !m || !sm) return null;
    const [x, y, z] = heliF.at;
    sm.project(x, y, z, heliPt);
    sm.project(x, y, z + spec.r / m.across, heliPt2);
    if (heliPt[0]! < -20 || heliPt[0]! > cw + 20 || heliPt[1]! < -20 || heliPt[1]! > ch + 20) return null;
    return { x: heliPt[0]!, y: heliPt[1]!, r: Math.hypot(heliPt2[0]! - heliPt[0]!, heliPt2[1]! - heliPt[1]!), e: heliP.e, n: heliP.n, h: heliP.h, hdg: heliP.hdg };
  }

  function heliOnScreen(s: Side): HeliHit | null {
    const spec = activeDef.flight?.heli, m = activeDef.flight?.metres;
    if (!spec || !m) return null;
    const hp = heliP;
    toWorld(s, planToLocal(m, hp.e, hp.n, hp.h, heliL), heliW, s.scale);
    const v = fly.view, x = heliW[0]!, y = heliW[1]!, z = heliW[2]!;
    const vz = v[2]! * x + v[6]! * y + v[10]! * z + v[14]!;
    if (vz > -0.05) return null;
    const f = 1 / Math.tan(FOV / 2);
    const nx = ((f / (cw / ch)) * (v[0]! * x + v[4]! * y + v[8]! * z + v[12]!)) / -vz + fly.lens[0]!;
    const ny = (f * (v[1]! * x + v[5]! * y + v[9]! * z + v[13]!)) / -vz + fly.lens[1]!;
    const r = ((f * spec.r * (1 / m.across) * s.scale) / -vz) * (ch / 2);
    if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.05) return null;
    return { x: ((nx + 1) / 2) * cw, y: ((1 - ny) / 2) * ch, r, e: hp.e, n: hp.n, h: hp.h, hdg: hp.hdg };
  }

  const cellTmp = new Float32Array(9);
  function fillSide(s: Side, b: BeatInfo, slot: number, off: Float32Array) {
    const def = defs.get(b.id)?.def ?? placeholder;
    const v = beatView(b, def, portrait);
    const p = place[b.index]!;
    const user = drags[b.index]!;
    s.index = slot;
    const base = turn(v, b.index), pitched = v.drag || v.phoneTilt;
    writeMat3(s.rot, base, v.tilt, v.pitch, pitched ? user.pitch : 0);
    s.group = b.el.dataset.group === "duo" ? 2 : b.el.dataset.group === "trio" ? 3 : 0;
    const cells = s.cells!, own = cellDrags[b.index]!;
    for (let c = 0; c < 3; c++) {
      if (s.group) writeMat3(cellTmp, base + own[c]!.yaw, v.tilt, v.pitch, pitched ? user.pitch + own[c]!.pitch : 0);
      cells.set(s.group ? cellTmp : s.rot, c * 9);
    }
    const d = deltas[slot]!, cd = cellDeltas[slot]!;
    if (slots.seen[slot] !== frameNo) {
      const pr = prevRot[slot]!, pc = prevCells[slot]!;
      if (slots.seen[slot] === frameNo - 1) {
        relRot(d, s.rot, pr);
        for (let c = 0; c < 27; c += 9) relRot(cd.subarray(c, c + 9), cells.subarray(c, c + 9), pc.subarray(c, c + 9));
      } else {
        d.set(IDENTITY3);
        for (let c = 0; c < 27; c += 9) cd.set(IDENTITY3, c);
      }
      pr.set(s.rot);
      pc.set(cells);
      slots.seen[slot] = frameNo;
    }
    s.delta = d;
    s.cellDelta = cd;
    off[0] = p.off[0]! + cam.panX;
    // A jump's departing beat stays where it was on screen while the page has already cut away under it.
    const sy = jump && b === jump.from ? jump.fromY : styled?.a === b ? styled.ya : styled?.b === b || (b.via && styled?.b.index === b.index) ? styled!.yb : scrollY;
    off[1] = (p.trackY === null ? p.off[1]! : (ch / 2 - (p.trackY - sy)) * k) + cam.panY;
    off[2] = cam.panZ;
    s.scale = p.scale * cam.zoom;
    // Orbit presets: pre-rotate the anchor by the inverse view so the view turns about it, not the world origin.
    if (cam.orbit > 0.001) {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cx = Math.cos(cam.pitch), sx = Math.sin(cam.pitch);
      const [o0, o1, o2] = [off[0]!, off[1]!, off[2]!];
      off[0] = o0 + (cy * o0 + sx * sy * o1 - cx * sy * o2 - o0) * cam.orbit;
      off[1] = o1 + (cx * o1 + sx * o2 - o1) * cam.orbit;
      off[2] = o2 + (sy * o0 - sx * cy * o1 + cx * cy * o2 - o2) * cam.orbit;
    }
    // Shift so the pivot lands where the origin would, keeping zoom centred on it.
    const [qx, qy, qz] = cam.pivot;
    for (let i = 0; i < 3; i++) off[i] = off[i]! - (s.rot[i]! * qx + s.rot[3 + i]! * qy + s.rot[6 + i]! * qz) * s.scale;
    s.draw = draw[b.index]!;
    const pair = (mobile && p.trackY === null && deckOf[b.index]! < 0 ? pairsDim : pairsFull)[b.act]!;
    s.c0 = pair[0]!;
    s.c1 = pair[1]!;
  }

  // A flight beat takes no drags: the camera, not the city, is what moves there.
  function dragOn(idx: number) {
    const b = beats[idx];
    if (!b) return false;
    const def = defs.get(b.id)?.def ?? placeholder;
    return viewFor(def, portrait).drag && !(b.camera && def.cameras?.[b.camera]?.fly);
  }

  let lit: HTMLElement | null = null;
  function markDraggable() {
    const el = dragOn(active) ? beats[active]!.el : null;
    if (el === lit) return;
    if (lit) delete lit.dataset.draggable;
    if (el) el.dataset.draggable = "1";
    // pan-y alone would also disable pinch-zoom; only a draggable beat needs horizontal touch.
    main.style.touchAction = el && deckOf[active]! < 0 ? "pan-y pinch-zoom" : "";
    lit = el;
  }

  // Each formation in view keeps its own user rotation; only the active one takes input.
  const uploaded = new WeakSet<Formation>();
  function announce(b: BeatInfo) {
    const f = builds!.cpu.get(b.key);
    if (!f || uploaded.has(f)) return;
    uploaded.add(f);
    canvas.dispatchEvent(new CustomEvent("formation:load", { bubbles: true, detail: { id: b.id, buildKey: b.key } }));
  }
  const take = input.take;
  function stepDrag(idx: number, dt: number, m: { dx: number; dy: number; held: boolean }, now: number) {
    if (stepped[idx] === frameNo) return;
    stepped[idx] = frameNo;
    const b = beats[idx]!;
    const v: View = beatView(b, defs.get(b.id)?.def ?? placeholder, portrait);
    const s = drags[idx]!;
    const live = idx === active && dragOn(idx);
    // Polled here because the def loads after the beat turns active.
    if (idx === active) phone.setActive(!!v.phoneTilt);
    const tilted = v.phoneTilt ? phone.step(dt, input.dragging) : null;
    // Owner: with motion on, only the phone should turn the shape.
    if (v.phoneTilt && idx === active && phone.live(now)) spinHeld[idx]! -= v.spin * dt;
    const rest = !live && Math.abs(s.yawVel) + Math.abs(s.pitchVel) + Math.abs(s.pitch) < 1e-5 && (!v.swing || Math.abs(s.yaw) < 1e-5);
    const idle = v.swing ? 0 : v.spin;
    if (tilted) drags[idx] = { ...s, yaw: tilted.yaw, pitch: tilted.pitch };
    else if (b.el.dataset.group) {
      cellDrags[idx] = stepCells(cellDrags[idx]!, live ? grab : -1, { dx: m.dx, dy: m.dy, held: m.held, idle, swing: v.swing > 0 }, dt);
    } else if (!rest) {
      drags[idx] = dragStep(
        s,
        { dx: live ? m.dx : 0, dy: live ? m.dy : 0, held: live && m.held, idle, swing: v.swing > 0 },
        dt,
      );
    }
    if (idx === active && now - yawShownAt > 250) {
      yawShownAt = now;
      const y = String(Math.round((drags[idx]!.yaw + (cellDrags[idx]![grab]?.yaw ?? 0)) * 100) / 100);
      if (canvas.dataset.yaw !== y) canvas.dataset.yaw = y;
    }
  }

  const scratch = new Float32Array(9);
  function screenMap(): ScreenMap | null {
    const b = beats[active];
    const f = b && builds!.cpu.get(b.key);
    if (!b || !f) return null;
    const v = beatView(b, defs.get(b.id)?.def ?? placeholder, portrait);
    const p = place[b.index]!;
    const user = drags[b.index]!;
    writeMat3(scratch, turn(v, b.index), v.tilt, v.pitch, v.drag || v.phoneTilt ? user.pitch : 0);
    const rot = scratch.slice();
    const sc = p.scale * cam.zoom;
    const ox = p.off[0]! + cam.panX;
    const oy = (p.trackY === null ? p.off[1]! : (ch / 2 - (p.trackY - scrollY)) * k) + cam.panY;
    const camZ = VIEW_H / 2 / Math.tan(FOV / 2);
    const pair = (mobile && p.trackY === null && deckOf[b.index]! < 0 ? pairsDim : pairsFull)[b.act]!;
    return {
      id: b.id,
      project(x, y, z, out) {
        const wx = (rot[0]! * x + rot[3]! * y + rot[6]! * z) * sc + ox;
        const wy = (rot[1]! * x + rot[4]! * y + rot[7]! * z) * sc + oy;
        const wz = (rot[2]! * x + rot[5]! * y + rot[8]! * z) * sc + cam.panZ;
        const d = camZ / (camZ - wz);
        out[0] = cw / 2 + (wx * d) / k;
        out[1] = ch / 2 - (wy * d) / k;
      },
      pos: f.pos,
      aux: f.aux,
      c0: pair[0]!,
      c1: pair[1]!,
      ground: GROUND,
    };
  }

  const pairNow = (y: number) => pairAt(y, screens, screenTops, vh, (d) => decks[d]!.pos);
  const nearAt = (y: number) => {
    const q = pairNow(y);
    return q.t >= 0.5 ? q.b : q.a;
  };

  function onActive(next: number) {
    mark(next);
    active = next;
    canvas.dataset.beat = String(next);
    document.dispatchEvent(new CustomEvent("story:beat", { detail: { index: next, el: beats[next]!.el } }));
    const b = beats[next]!;
    if (b.camera) canvas.dataset.camera = b.camera;
    else delete canvas.dataset.camera;
    activeDef = defs.get(b.id)?.def ?? placeholder;
    markDraggable();
    altCache = null;
    void ensureDef(b.id);
    if (b.actionAsk && opts.status && !b.actionAsk.dataset.checked) {
      b.actionAsk.dataset.checked = "1";
      const show = (t: string) => {
        b.actionAsk!.textContent = `Agent status: ${t}`;
        delete b.actionAsk!.dataset.pending;
      };
      opts.status().then(() => show("available"), () => show("offline"));
    }
    plan();
  }

  let last = performance.now();
  let vt = 0;
  let ready = false;

  function tick(now: number) {
    if (dead) return;
    try {
      frameNo++;
      slots.begin(frameNo);
      const rawDt = (now - last) / 1000;
      last = now;
      const dt = Math.min(rawDt, 1 / 20) * slow;
      // A worker engine reports its own frame times; the main loop's pace says nothing about the GPU.
      if (!remote) pushFrame(rawDt * 1000, engine.takeGpu?.());
      lenis!.raf(now);
      if (layoutDirty) layout();
      else if (sizeDirty) applySize();
      else if (placeDirty) placeBeats();
      vt += Math.max(0, rawDt) * slow;
      const time = vt;
      const y = scrollY;
      const p = pairNow(y);
      const near = p.t >= 0.5 ? p.b : p.a;
      if (near !== active) onActive(near);
      const i = p.a;
      const j = p.b;
      const sm = smooth(p.t);
      const pos = i + sm;

      // camera preset of the beat in focus, eased
      const nb = beats[active]!;
      const live = defs.get(nb.id)?.def;
      if (live && live !== activeDef) {
        activeDef = live;
        altCache = null;
        markDraggable();
      }
      const preset = nb.camera ? activeDef.cameras?.[nb.camera] : undefined;
      const ca = damp(3, dt);
      cam.yaw += ((preset?.yaw ?? 0) - cam.yaw) * ca;
      cam.pitch += ((preset?.pitch ?? 0) - cam.pitch) * ca;
      cam.zoom += ((preset?.zoom ?? 1) - cam.zoom) * ca;
      cam.panX += ((preset?.pan[0] ?? 0) - cam.panX) * ca;
      cam.panY += ((preset?.pan[1] ?? 0) - cam.panY) * ca;
      cam.panZ += ((preset?.pan[2] ?? 0) - cam.panZ) * ca;
      cam.dim += ((preset?.dim ?? 0) - cam.dim) * ca;
      for (let i = 0; i < 3; i++) cam.pivot[i] = cam.pivot[i]! + ((preset?.pivot?.[i] ?? 0) - cam.pivot[i]!) * ca;
      cam.orbit += ((preset?.pivot ? 1 : 0) - cam.orbit) * ca;

      for (let b = 0; b < draw.length; b++) {
        // Off the pair, a deck's other cards stay a screen away like the beats beside it.
        const d = b === i ? (i === j ? 0 : sm) : b === j ? 1 - sm : Math.max(1, Math.abs(pos - b));
        if (d < 0.6) draw[b] = Math.min(1, draw[b]! + dt / 3.2);
        else if (d > 1.2) draw[b] = 0;
      }
      // A jump's two beats show in full: the morph between them is the transition, not a draw-in.
      if (jump) draw[jump.from.index] = draw[jump.to.index] = 1;
      // Same for a styled scroll: the style is the reveal.
      if (styled) draw[styled.a.index] = draw[styled.b.index] = 1;

      clock = time;
      if (pilotWant && flyW > 0.5) {
        pilotWant = false;
        pilot.take();
      }
      if (jump && (jump.t0 === null ? time - jump.asked > JUMP_WAIT_S : time - jump.t0 > jumpS())) {
        if (jump.seq && jumpMode === "calm") void revealCopy(jump.to);
        jump = null;
      }
      // Landing on the arriving beat starts a new pair; a style still playing into it would be cut mid-sweep.
      const fwd = !!styled && styled.b === beats[i] && styled.a.index < i;
      // A deck at rest pairs its card with the next screen, so a swipe back must also finish its style.
      const back = !!styled && styled.a === beats[i] && styled.b !== beats[j] && p.t === 0;
      const held = !jump && (fwd || back) ? styled : null;
      const pt = held ? (fwd ? 1 : 0) : p.t;
      const ba = jump ? jump.from : held ? held.a : beats[i]!;
      const bb = jump ? jump.to : held ? held.b : beats[j]!;
      const m = take();
      stepDrag(active, dt, m, now);
      stepDrag(i, dt, m, now);
      stepDrag(j, dt, m, now);
      for (let k = 0; k < beats.length; k++) {
        if (k === active || k === i || k === j || onSides.includes(k)) spinT[k]! += dt;
        else if (spinT[k]) [spinT[k], spinHeld[k], drags[k], cellDrags[k]] = [0, 0, { yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 }, restCells()];
      }
      // Settled on the fly-by, the city morphs to a variant that packs the next landmark denser.
      const settled = ba === bb && !!flight && ba.key === flightKey && flyW > 0.5;
      if (settled && !allDetail) {
        const lms = activeDef.flight!.landmarks;
        // Watch stops have no landmark and so no variant; skip them rather than build a plain city under a new key.
        const rk = routeKey();
        const first = new Set(planned?.map((c) => c.key));
        const ahead = [
          ...new Set(
            flightAhead(flight!, time - flyT0)
              .map((l) => (rk && first.has(l) ? rk : lms.findIndex((x) => x.key === l) + 1))
              .filter((v) => v !== 0)
              .map((v) => (typeof v === "string" ? v : detailKey(ba.key, [v]))),
          ),
        ];
        if (ahead.join() !== detailWant.join()) {
          detailWant = ahead;
          plan();
        }
        const [lt = "", ln] = ahead;
        if (lt !== legKey) [legKey, legT0] = [lt, time];
        const cur = dWant ? dB : dA;
        const goal = cur !== lt && cur !== ln ? lt : cur === lt && ln && time - legT0 > DETAIL_HOLD_S ? ln : cur;
        // The goal goes into the side the dots have left, and only once it is on the GPU, so no target ever jumps under a dot.
        if (goal !== cur && slots.slotFor(goal, builds!.cpu, [dA || entryKey(ba), dB || entryKey(ba), ba.key]) >= 0) {
          if (dWant) dA = goal;
          else dB = goal;
          dWant = 1 - dWant;
        }
      } else if (dA || dB || detailWant.length) {
        [dA, dB, dWant, legKey, detailWant] = ["", "", 0, "", []];
        plan();
      }
      // Into an act that sets `via`, the dots pass through that formation; only on a plain scroll once it is built.
      const vf = !jump && !settled && !morphPin ? viaOf(ba, bb, actVia) : null;
      const vReady = !!vf && ba.index < bb.index && builds!.cpu.has(viaKey(vf));
      if (vReady) {
        const vp = `${ba.index}-${bb.index}`;
        if (vp !== viaPair) [viaPair, viaM] = [vp, Math.round(pt)];
        // Scrolled on while it still plays: finish fast instead of holding the reader on the waypoint.
        const rate = (held && p.t > 0.02 ? 5 : 1) * dt / VIA_S;
        viaM += Math.max(-rate, Math.min(rate, pt - viaM));
      } else viaPair = "";
      const vs = vReady ? viaStage(viaM) : null;
      const vb = vReady ? viaBeat(vf!, bb) : null;
      const keyA = jump?.fromKey ?? (vs?.side === "A" ? viaKey(vf!) : settled && !allDetail ? dA || entryKey(ba) : entryKey(ba));
      // A jump onto the city waits for the route variant rather than printing the plain city and swapping under it.
      const waitRoute = jump && bb.key === flyBeat?.key && time - jump.asked < ROUTE_WAIT_S && routeKey();
      const keyB = vs?.side === "B" ? viaKey(vf!) : settled && !allDetail ? dB || entryKey(ba) : waitRoute ? routeKey() : entryKey(bb);
      const keep = [keyA, keyB, ba.key, ...(shown ? [slots.keys[shown[0]]!, slots.keys[shown[1]]!] : [])];
      for (const k of refreshing) {
        if (!slots.keys.includes(k)) refreshing.delete(k);
        else if (!builds!.isStale(k) && slots.reupload(k, builds!.cpu)) refreshing.delete(k);
      }
      const sa = slots.slotFor(keyA, builds!.cpu, keep);
      const sb = slots.slotFor(keyB, builds!.cpu, keep);
      const dNow = (dWant ? dB : dA) || [keyB, keyA].find((k) => k.includes("--d")) || "";
      if (canvas.dataset.detail !== dNow) canvas.dataset.detail = dNow;
      // A side whose target is not on the GPU yet holds the other formation instead of blanking.
      const fa = vs?.side === "A" ? vb! : ba, fb = vs?.side === "B" ? vb! : bb;
      let ka = fa, kb = fb, ua = -1, ub = -1;
      if (sa >= 0 && sb >= 0) {
        [ua, ub] = [sa, sb];
        shown = [sa, sb];
      } else if (sa >= 0) {
        ua = ub = sa;
        kb = fa;
      } else if (sb >= 0) {
        ua = ub = sb;
        ka = fb;
      }
      styled = null;
      if (ua >= 0) {
        announce(ka);
        announce(kb);
        // Scroll transitions rotate (owner): each new pair of beats gets the next style; scrubbing back keeps it.
        const [pa, pb] = vs ? [ba, bb] : [ka, kb];
        const pair = `${Math.min(pa.index, pb.index)}-${Math.max(pa.index, pb.index)}`;
        // A same-model pair (Chicago overview/fly) still claims the pair, else styleM keeps its p.t and the way back skips the style.
        if (pair !== stylePair) {
          if (ua !== ub && !vs) {
            styleK = (styleK + 1) % ROTATION.length;
            styleN = morphPin || ROTATION[styleK]!;
          }
          [stylePair, styleM] = [pair, Math.round(pt)];
        }
        // Art changing sides always scans (owner), sweeping the way the art moves (4 = right to left).
        const side = (b: BeatInfo) => b.el.dataset.art ?? "right";
        const [sa0, sb0] = [side(ka), side(kb)];
        const across = !morphPin && sa0 !== sb0 && sa0 !== "above" && sb0 !== "above";
        if (Math.abs(styleM - Math.round(styleM)) < 1e-3) styleFrom = Math.round(styleM);
        frame.style = jump || settled || vs ? 0 : across ? (sa0 === "left" ? 3 : 4) : styleFrom === 1 ? (BACK_STYLE[styleN] ?? styleN) : styleN;
        // The pager crosses a section in half a second; a style plays on its own clock so it can be seen.
        styleM += Math.max(-dt / STYLE_S, Math.min(dt / STYLE_S, pt - styleM));
        const rest = (b: BeatInfo) => (b.index ? tops[b.index]! : 0);
        // Both beats hold their settled place until the style ends, so a scrolled-away model still plays out on screen.
        // Only while it plays: at rest the pin would hold a beat at its stop even when the page sits elsewhere.
        styled = frame.style && ua !== ub && Math.abs(pt - styleM) > 1e-3 ? { a: ka, b: kb, ya: rest(ka), yb: rest(kb), e: smooth(styleM) } : null;
        if (vs && ua !== ub && Math.abs(pt - viaM) > 1e-3) styled = { a: ba, b: bb, ya: rest(ba), yb: rest(bb), e: vs.m };
        fillSide(sideA, ka, ua, offA);
        fillSide(sideB, kb, ub, offB);
        onSides = [ka.index, kb.index, ba.index, bb.index];
        if (jump && jump.t0 === null && ua !== ub) jump.t0 = time;
        const jt = jump?.t0 != null ? Math.min(1, (time - jump.t0) / jumpS()) : 0;
        frame.morph = ua === ub ? 0 : jump ? smooth(jt) : settled ? dWant : pt;
        frame.print = jump?.t0 != null && ua !== ub ? Math.max(1e-3, jt) : 0;
        if (styled) frame.morph = styled.e;
        else if (vs && ua !== ub) frame.morph = vs.m;
        const vd = vs && ua !== ub ? `${vf}:${viaM.toFixed(2)}` : "";
        if (canvas.dataset.via !== vd) canvas.dataset.via = vd;
        if (canvas.dataset.style !== String(frame.style)) canvas.dataset.style = String(frame.style);
        const js = jump ? `${ka.key}>${kb.key}:${jump.t0 === null ? "wait" : jt.toFixed(2)}` : "";
        if (canvas.dataset.jump !== js) canvas.dataset.jump = js;
        frame.jump = settled && ua !== ub ? 1 : 0;
      }
      // The flight runs while its beat is active; on leaving, it blends out over whichever side still shows it.
      // Boarding from the overview enters the fly camera from the preset pose, so the zoom has no pop.
      const flyOn = (!!preset?.fly || pilot.engaged()) && !!activeDef.flight && ua >= 0 && !reduceMq.matches;
      heliBeat = !!activeDef.flight?.heli && ua >= 0 && !reduceMq.matches;
      if (flyOn && !flight) flightKey = nb.key;
      const flySide = ua < 0 ? null : ka.key === flightKey ? sideA : kb.key === flightKey ? sideB : null;
      const hs = activeDef.flight?.heli, hm = activeDef.flight?.metres;
      if (hs && hm) {
        const seated = pilot.aboard() && !pilot.boarding();
        if (!seated || pilot.riding()) heliT += dt * hoverK;
        heliP = heliPose(hs.loop, heliT);
        // In the chase view the craft is drawn where the player flies it; heliP stays the lap the seat rides.
        const chase = pilot.chase(), hp = chase ?? heliP;
        planToLocal(hm, hp.e, hp.n, hp.h, heliF.at);
        heliF.yaw = hp.hdg * DEG;
        heliF.bank = hp.bank * DEG;
        heliF.tilt = hp.tilt * DEG;
        heliF.boom = chase ? pilot.boom() : 0;
        if (chase) heliF.vis = chase.vis;
        else heliF.vis += ((seated ? 0 : 1) - heliF.vis) * damp(3, dt);
        frame.heli = heliF;
      } else frame.heli = undefined;
      if (heliBeat && !skyAsked) {
        skyAsked = true;
        void import("./sky-net").then((m) => {
          if (dead) return;
          sky = m.createSky();
          sky.onCrash((c) => pilot.crash(c.edge));
        }, () => {});
      }
      const peers = sky?.update(now, heliBeat, hs && hm ? pilot.craft() : null);
      if (sky && peers && hs && hm) {
        const shown: number[] = [];
        for (let k = 0; k < peerF.length; k++) {
          const p = peers[k], d = peerF[k]!;
          if (!p) {
            peersOut[k] = null;
            continue;
          }
          planToLocal(hm, p.e, p.n, p.h, d.at);
          d.yaw = p.hdg * DEG;
          d.bank = p.bank * DEG;
          d.tilt = p.tilt * DEG;
          d.vis = p.vis;
          d.boom = p.boom;
          peersOut[k] = d;
          if (p.vis >= 0.5) shown.push(p.id);
        }
        frame.peers = peersOut;
        const ids = shown.sort((x, y) => x - y).join(",");
        const st = sky.state(), tag = `${st.role}:${st.group}:${st.id}`;
        if (tag !== skyTag) canvas.dataset.sky = skyTag = tag;
        if (ids !== peersTag) canvas.dataset.skyPeers = peersTag = ids;
      } else frame.peers = undefined;
      frame.fireworks = fireworksFrame(time);
      frame.bikes = bikesPin ? BIKES_LEVELS[bikesPin] : undefined;
      frame.fly = flyFrame(flyOn ? flySide : null, flySide, time, dt);
      if (!heliNow && heliBeat && flyW < 0.3 && heliF.vis > 0.5 && !pilot.engaged()) heliNow = heliOnPreset();

      // pointer
      const tx = (rawX - cw / 2) * k;
      const ty = (ch / 2 - rawY) * k;
      if (!hasPointer && mouseWant) {
        hasPointer = true;
        mouse[0] = tx;
        mouse[1] = ty;
      }
      mouseOn += ((now - lastMove > 2500 || input.dragging ? 0 : mouseWant) - mouseOn) * damp(6, dt);
      if (hasPointer && dt > 0) {
        const px = mouse[0]!, py = mouse[1]!;
        const a = damp(22, dt);
        mouse[0] = px + (tx - px) * a;
        mouse[1] = py + (ty - py) * a;
        let vx = (mouse[0] - px) / dt;
        let vy = (mouse[1] - py) / dt;
        const vm = Math.hypot(vx, vy);
        if (vm > 14) {
          vx *= 14 / vm;
          vy *= 14 / vm;
        }
        const bl = damp(20, dt);
        mouseVel[0] = mouseVel[0]! + (vx - mouseVel[0]!) * bl;
        mouseVel[1] = mouseVel[1]! + (vy - mouseVel[1]!) * bl;
      }

      altCache ??= activeDef.alt?.() ?? DEFAULT_ALT;
      const top = tops[i]!;
      frame.beat = j !== i && tops[j]! > top ? clamp01((y - top) / (tops[j]! - top)) : p.t;
      frame.time = time;
      frame.dt = dt;
      frame.intro = Math.min(1, (time - introT0) / introS);
      frame.mouseOn = mouseOn * (1 - flyW);
      // Read by the cheat menu (pulse + hint); written only on change to keep DOM work off the frame.
      const egg = (flyW > 0.5 || heliBeat) && !pilot.engaged() ? "pilot" : "";
      if (egg !== eggHere) {
        eggHere = egg;
        if (egg) document.documentElement.dataset.eggHere = egg;
        else delete document.documentElement.dataset.eggHere;
      }
      frame.yaw = cam.yaw;
      frame.pitch = cam.pitch;
      // The overview's dim fights additive pile-up; up close points stand alone, so only a light dim keeps the form legible.
      hold += (holdTo - hold) * damp(5, dt || 1 / 60);
      frame.dim = Math.max(hold, cam.dim + (FLY_DIM - cam.dim) * flyW);
      frame.dispersion = dispersion;
      frame.alt = altCache;
      frame.pulse = activeDef.pulse?.(time) ?? 0;
      // Scroll-placed points (skyline, page dust) glide from where the jump left with the morph, not with the cut.
      const je = jump ? (jump.t0 === null ? 0 : Math.min(1, (time - jump.t0) / jumpS())) : 1;
      frame.scroll = (jump ? jump.fromY + (y - jump.fromY) * smooth(je) : styled ? styled.ya + (styled.yb - styled.ya) * styled.e : y) * k;
      frame.ends = jump ? [jump.fromY * k, y * k] : styled ? [styled.ya * k, styled.yb * k] : undefined;
      engine.frame(frame);
      countFrame();

      if (ua >= 0 && !ready) {
        ready = true;
        // "on" hides the posters, so it waits until the worker has actually drawn a formation.
        void (engine.drawn?.() ?? Promise.resolve()).then(() => {
          if (dead) return;
          root.dataset.gl = "on";
          window.__particles = api;
          window.dispatchEvent(new CustomEvent("particles:ready", { detail: api }));
        });
      }
      // CSS hides the h1 while the dots draw the name (owner); a fallback formation can't, so it shows again.
      const fellBack = defs.get("name")?.fallback === true;
      if (nameEl && fellBack !== nameShown) {
        nameShown = fellBack;
        nameEl.style.opacity = fellBack ? "1" : "";
      }
      if (debug) {
        for (let n = 0; n < 3; n++) look[n] = v3[1]![n]! - v3[0]![n]!;
        debug({
          dt: rawDt,
          beat: nb.id,
          pos,
          art: nb.el.dataset.art ?? "right",
          level,
          cam,
          flyW,
          route: canvas.dataset.flight ?? "",
          look: flyW > 0 ? look : null,
          dots: quality.size,
          shot: canvas.dataset.shot ?? "",
          detail: allDetail ? "full" : (canvas.dataset.detail ?? ""),
          eye: flyMetres(),
          pilot: pilot.dev && flyW > 0.5 ? pilot.hud() : "",
          intro: introPick.name,
        });
      }
      adapt(now);
      raf = requestAnimationFrame(tick);
    } catch (e) {
      console.warn("particles stopped:", e);
      teardown();
    }
  }

  const pilot = createPilot(listeners.signal, () => flyW > 0.5, () => heliNow, () => heliP);
  const debug = createDebug(pilot.dev);
  // ---- Studio (?debug): one live control per live registry param (STUDIO.md) ----
  let pilotWant = false;
  let bikesPin = boot.get("bikes");
  let trioSet = boot.get("trio");
  const num = (v: string | null | undefined) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
  openShare.sky = num(boot.get("skyshare"));
  openShare.name = num(boot.get("nameshare"));
  // Drops the cached name so plan() rebuilds it; the frame loop re-uploads what it finds missing.
  // Name keys whose rebuilt buffer is still to be swapped in; the old one stays on screen meanwhile.
  const refreshing = new Set<string>();
  const rebuildName = () => {
    for (const b of beats) {
      if (b.id !== "name") continue;
      if (slots.keys.includes(b.key) && builds!.cpu.has(b.key)) {
        refreshing.add(b.key);
        builds!.refresh(b.key);
      } else {
        builds!.invalidate(b.key);
        slots.release(b.key);
      }
    }
    plan();
  };
  // The menu sets all three shares in a row; one rebuild covers them.
  let rebuildQueued = false;
  const queueRebuild = () => {
    if (rebuildQueued) return;
    rebuildQueued = true;
    queueMicrotask(() => {
      rebuildQueued = false;
      rebuildName();
    });
  };
  canvas.dataset.morph = Object.keys(MORPH_STYLE).find((k) => MORPH_STYLE[k] === morphPin) ?? "";
  // Fireworks, fly and pilot are watched on the city, so they head there from elsewhere.
  const toCity = () => {
    if (flyBeat && !flight) goTo(flyBeat.el, false);
  };
  const flySpec = () => (flyBeat ? defs.get(flyBeat.id)?.def.flight : undefined);
  const studio: Studio = {
    fireworks: {
      get: () => fwForce,
      set(v) {
        fwForce = v;
        fwInstant = true;
        // Without a flight yet the show waits for one (flyFrame), then starts at once.
        if (flight || v === "off" || v === null) fireworksForce(clock, true);
        else fwClock = { anchor: 0 };
        if (v === "off" && flight) dropWatch(flight, clock - flyT0);
        if (v !== null && v !== "off") toCity();
      },
      again: () => studio.fireworks.set(fwForce && fwForce !== "off" ? fwForce : "now"),
      note: () => (fwForce && fwForce !== "off" && !fwClock.anchor ? "starts when the tour does" : fwShow.phase === "soon" ? `soon: ${(-fwShow.t).toFixed(0)} s` : fwShow.phase === "idle" ? "idle" : `${fwShow.phase} ${fwShow.t.toFixed(0)} s`),
    },
    fly: {
      get: () => flyPin,
      set(v) {
        flyPin = v;
        const lm = flySpec()?.landmarks.find((l) => l.key === v);
        if (flight && lm) {
          if (pilot.engaged()) pilot.handBack();
          flyNext(flight, clock - flyT0, { key: lm.key, at: lm.at, lm });
        } else if (!flight) {
          // Re-planned around the pin; its route variant is built for it.
          [planned, flown] = [null, false];
          plan();
          if (v) toCity();
        }
      },
      again: () => studio.fly.set(flyPin),
      options() {
        // The city's chunk may not be loaded yet; the panel's poll picks the landmarks up once it is.
        if (flyBeat && !flySpec()) void ensureDef(flyBeat.id);
        return flySpec()?.landmarks.map((l) => l.key) ?? [];
      },
      note: () => (flight ? `route ${flight.route.slice(-3).join(" > ")}` : ""),
    },
    pilot: {
      get: () => (pilot.engaged() || pilotWant ? "" : null),
      set(v) {
        if (v === null) {
          pilotWant = false;
          pilot.handBack();
        } else if (flyW > 0.5) pilot.take();
        else {
          pilotWant = true;
          toCity();
        }
      },
      note: () => (pilotWant ? "flying to the city first" : pilot.engaged() ? "WASD and mouse; C copies a ?cam link" : ""),
    },
    morph: {
      get: () => canvas.dataset.morph || null,
      set(v) {
        morphPin = MORPH_STYLE[v ?? ""] ?? 0;
        canvas.dataset.morph = morphPin ? v! : "";
        // The pair on screen plays the pin from its next transition.
        if (morphPin) styleN = morphPin;
        plan();
      },
    },
    intro: {
      get: () => introPin,
      set(v) {
        introPin = v;
        studio.intro.again!();
      },
      // From the top, where the landing shows it.
      again() {
        introPick = pickIntro({ pin: introPin, month: seeded ? 5 : new Date().getMonth(), rand });
        introS = INTRO_LEN[introPick.name] ?? INTRO_S;
        [frame.introKind, frame.introSide] = [introPick.kind, introPick.side];
        canvas.dataset.intro = introPick.name;
        lenis!.scrollTo(0, { immediate: true, force: true });
        introT0 = clock;
      },
      note: () => `playing ${introPick.name}`,
    },
    trio: {
      get: () => trioSet,
      set(v) {
        trioSet = v;
        // A new variant is a new build (focus rides in the key), planned like any other.
        for (const wrap of setTrio(v)) {
          const b = beats.find((x) => x.el === wrap);
          if (!b) continue;
          b.key = `${buildKey(b.id, beatFocus(b.el))}--g${b.el.dataset.group}`;
          byKey.set(b.key, b);
        }
        layoutDirty = true;
        plan();
      },
      off: () => (document.querySelector(".two-grid.trio") ? "" : "Two-up layout only: 1024 px and up, without ?layout=one"),
    },
    skyshare: {
      get: () => (openShare.sky === undefined ? null : String(openShare.sky)),
      set(v) {
        openShare.sky = num(v);
        queueRebuild();
      },
    },
    nameshare: {
      get: () => (openShare.name === undefined ? null : String(openShare.name)),
      set(v) {
        openShare.name = num(v);
        queueRebuild();
      },
    },
    // Derived: the menu sets sky and name; dust only reports what is left.
    dustshare: {
      get: () => (openShare.sky === undefined && openShare.name === undefined ? null : String(Math.round(openSplit(openShare).dust * 100) / 100)),
      set: () => queueRebuild(),
    },
    jump: {
      get: () => (jumpMode === "fast" ? null : jumpMode),
      set(v) {
        jumpMode = v === "calm" || v === "cut" ? v : "fast";
      },
    },
    bikes: {
      get: () => bikesPin,
      set(v) {
        bikesPin = v && v in BIKES_LEVELS ? v : null;
      },
    },
    level: {
      get: () => (levelPin === null ? null : String(levelPin)),
      set(v) {
        levelPin = levelOf(v);
        applyLevel(levelPin ?? ladder.level);
      },
      note: () => `level ${level}${levelPin === null ? ", adapting" : ", held"}; ${quality.size}² allocated`,
    },
  };
  // Timeline targets build queued once idle after load, so the first far jump never waits (owner: 2-3 s lag).
  const idleOnce = (fn: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 1500 }) : window.setTimeout(fn, 200));
  void (async () => {
    const stops = new Set<string>();
    for (const a of document.querySelectorAll<HTMLAnchorElement>("nav.timeline a[href^='#']")) {
      const t = a.hash.length > 1 ? document.getElementById(decodeURIComponent(a.hash.slice(1))) : null;
      const b = t && beats.find((x) => x.el === t || x.el.contains(t) || t.contains(x.el));
      if (b && !b.via) stops.add(b.key);
    }
    await new Promise<void>((r) => idleOnce(r));
    const t0 = performance.now();
    // Workers build them; the main thread only receives each one, so queueing all at once is safe.
    if (pool.length) {
      try {
        const extra = Math.min(2, Math.max(0, (navigator.hardwareConcurrency || 4) - 3));
        for (let i = 0; i < extra; i++) spawn();
      } catch {
        /* the one worker still builds them */
      }
      builds!.preLimit = Math.max(1, pool.length);
    }
    await Promise.all([...stops].map((key) => builds!.prebuild(key).then(() => {
      canvas.dataset.prebuilt = String((Number(canvas.dataset.prebuilt) || 0) + 1);
      canvas.dataset.prebuildMs = String(Math.round(performance.now() - t0));
    })));
  })();
  if (debug) void import("./studio-menu").then((m) => m.mountStudio(studio));
  const flyMetres = (): [number, number, number] | null => {
    const m = activeDef?.flight?.metres;
    if (!m) return null;
    const dist = Math.hypot(...localDeltaM(m, aimL, eyeL, dM));
    return [localToPlan(m, eyeL, dM)[2], dist, localToPlan(m, aimL, dM)[2]];
  };
  const look = new Float32Array(3);
  layout();
  const start = nearAt(scrollY);
  void ensureDef(beats[start]!.id);
  onActive(start);
  raf = requestAnimationFrame(tick);
  return api;
}
