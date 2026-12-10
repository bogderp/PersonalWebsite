import { Engine, type FrameInput } from "./engine";
import { fold } from "./fold";
import type { Formation, Theme } from "./types";

// Messages carry `op`, never `id`: e2e hooks read `id` off every Worker message as a build request.
export type EngineCall =
  | { op: "init"; canvas: OffscreenCanvas; size: 320 | 192; simulate: boolean; theme: Theme }
  | { op: "fraction"; frac: number }
  | { op: "theme"; theme: Theme }
  | { op: "formation"; slot: number; f: Formation }
  | { op: "resize"; w: number; h: number; dpr: number }
  | { op: "frame"; f: FrameInput; seq: number }
  | { op: "destroy" };
export type EngineReply =
  | { op: "ready"; simulated: boolean }
  | { op: "error"; message: string }
  | { op: "lost" }
  | { op: "fail"; message: string }
  | { op: "frame"; ms: number; seq: number };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<EngineCall>) => void) | null;
  postMessage(m: EngineReply): void;
  requestAnimationFrame?: (cb: (now: number) => void) => number;
  close(): void;
};

let engine: Engine | null = null;
let pending: FrameInput | null = null;
let scheduled = false;
let last = 0;
let seq = 0;
let dead = false;

function fail(e: unknown) {
  if (dead) return;
  dead = true;
  scope.postMessage({ op: "fail", message: String(e) });
}

function render(now: number) {
  scheduled = false;
  const f = pending;
  pending = null;
  if (!f || !engine || dead) return;
  try {
    engine.frame(f);
  } catch (e) {
    return fail(e);
  }
  scope.postMessage({ op: "frame", ms: last ? now - last : 0, seq });
  last = now;
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  if (scope.requestAnimationFrame) scope.requestAnimationFrame(render);
  else setTimeout(() => render(performance.now()), 16);
}

scope.onmessage = ({ data: m }) => {
  if (dead) return;
  try {
    switch (m.op) {
      case "init":
        engine = new Engine(m.canvas, { size: m.size, simulate: m.simulate, theme: m.theme });
        m.canvas.addEventListener("webglcontextlost", () => {
          dead = true;
          scope.postMessage({ op: "lost" });
        });
        scope.postMessage({ op: "ready", simulated: engine.simulated });
        return;
      case "frame":
        pending = pending ? fold(pending, m.f) : m.f;
        seq = m.seq;
        return schedule();
      case "fraction":
        return engine?.setFraction(m.frac);
      case "theme":
        return engine?.setTheme(m.theme);
      case "formation":
        return engine?.setFormation(m.slot, m.f);
      case "resize":
        return engine?.resize(m.w, m.h, m.dpr);
      case "destroy":
        dead = true;
        engine?.destroy();
        return scope.close();
    }
  } catch (e) {
    if (m.op === "init") scope.postMessage({ op: "error", message: String(e) });
    else fail(e);
  }
};
