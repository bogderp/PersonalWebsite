import type { FrameInput } from "./engine";
import type { EngineCall, EngineReply } from "./engine.worker";
import type { Formation } from "./types";
import { VIEW_H } from "./view";
import { remapTrio } from "./formations/trio-layout";

interface Probe {
  uploads: number;
  /** Largest folded dt handed to the engine, and largest it actually simulated. */
  maxDt: number;
  maxSimDt: number;
  send?(m: { lose?: boolean; stallMs?: number }): void;
}

/** The part of Engine the director drives, so a worker proxy can stand in for it. */
export interface EngineLike {
  readonly simulated: boolean;
  /** A GPU timer exists where the context lives; without it quality probes by frame time alone. */
  readonly timed: boolean;
  readonly worldPerPx: number;
  setFraction(frac: number): void;
  /** `changed` marks texels whose target differs from the slot's last upload: they land on the next step instead of travelling. */
  setFormation(slot: number, f: Formation, changed?: Uint8Array): void;
  resize(w: number, h: number, dpr: number): void;
  frame(f: FrameInput): void;
  destroy(): void;
  /** Resolves once the last frame passed to `frame` is on screen; absent when `frame` draws synchronously. */
  drawn?(): Promise<void>;
  /** Main-thread engines only; a worker engine sends its GPU samples with each frame instead. */
  takeGpu?(): number;
}

/**
 * Runs the engine in a worker on an OffscreenCanvas. Without a GPU, Chrome's compositor commit
 * waits on every WebGL frame, so a main-thread engine turns each frame into a long task.
 * Rejects when unsupported; the canvas may already be transferred then, so callers swap it.
 */
export function remoteEngine(
  canvas: HTMLCanvasElement,
  o: { size: number; simulate: boolean },
  hooks: { onFrame(ms: number, gpuMs: number): void; onFail(e: Error): void },
): Promise<EngineLike> {
  return new Promise((resolve, reject) => {
    if (!("transferControlToOffscreen" in canvas)) return reject(new Error("no OffscreenCanvas"));
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    const post = (m: EngineCall, t: Transferable[] = []) => worker.postMessage(m, t);
    let cssH = 1;
    let sent = 0;
    let shown = 0;
    const waits: { seq: number; done: () => void }[] = [];
    let dead = false;
    let ready = false;
    // e2e reads what the worker really uploaded and simulated, and can poke it, through this hook.
    const probe = (globalThis as { __particlesProbe?: Probe }).__particlesProbe;
    if (probe) probe.send = (m) => !dead && post({ op: "test", ...m });
    const stop = () => {
      dead = true;
      worker.terminate();
    };
    const api: EngineLike = {
      simulated: false,
      timed: false,
      get worldPerPx() {
        return VIEW_H / cssH;
      },
      setFraction: (frac) => !dead && post({ op: "fraction", frac }),
      setFormation: (slot, f, changed) => !dead && post({ op: "formation", slot, f, changed }),
      resize(w, h, dpr) {
        cssH = h;
        if (!dead) post({ op: "resize", w, h, dpr });
      },
      frame: (f) => !dead && post({ op: "frame", f: remapTrio(f), seq: ++sent }),
      drawn: () => new Promise<void>((done) => (shown >= sent ? done() : waits.push({ seq: sent, done }))),
      destroy() {
        if (dead) return;
        post({ op: "destroy" });
        dead = true;
      },
    };
    const down = (e: Error) => {
      if (dead) return;
      stop();
      if (ready) hooks.onFail(e);
      else reject(e);
    };
    worker.onmessage = ({ data: m }: MessageEvent<EngineReply>) => {
      if (m.op === "frame") {
        shown = m.shown;
        for (let i = waits.length - 1; i >= 0; i--) if (waits[i]!.seq <= shown) waits.splice(i, 1)[0]!.done();
        if (probe) {
          probe.uploads += m.uploads;
          probe.maxDt = Math.max(probe.maxDt, m.dt);
          probe.maxSimDt = Math.max(probe.maxSimDt, m.simDt);
        }
        hooks.onFrame(m.ms, m.gpu);
      } else if (m.op === "ready") {
        ready = true;
        resolve(Object.assign(api, { simulated: m.simulated, timed: m.timed }));
      } else if (m.op === "lost") {
        if (!ready) return down(new Error("context lost"));
        stop();
        canvas.dispatchEvent(new Event("webglcontextlost"));
      } else down(new Error(m.message));
    };
    worker.onerror = (e) => {
      e.preventDefault();
      down(new Error(e.message || "engine worker failed"));
    };
    try {
      const off = canvas.transferControlToOffscreen();
      post({ op: "init", canvas: off, ...o }, [off]);
    } catch (e) {
      stop();
      reject(e);
    }
  });
}
