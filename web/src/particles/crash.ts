// A pilot's mid-air crash: boom, cover fade, respawn at a map edge, then a short autopilot. Timeline in ms from the crash.
import { SKY_BOUNDS as B, type SkyEdge } from "./sky-protocol";

export const CRASH = { boom: 500, coverAt: 150, cover: 400, respawn: 1300, fadeIn: 600, auto: 4000, autoV: 60, calm: 600, spawnH: 250 } as const;
const CENTRE = { e: 600, n: -600 };
// Past the soft zone, so pushBack doesn't fight the spawn.
const INSET = B.soft + 300;

export interface Spawn {
  e: number;
  n: number;
  h: number;
  hdg: number;
}

/** Edge spawn on the middle 60% of that edge, heading at the city centre. */
export function respawnPose(edge: SkyEdge, rnd: () => number = Math.random): Spawn {
  const r = 0.2 + 0.6 * Math.min(1, Math.max(0, rnd()));
  const alongE = B.e[0] + (B.e[1] - B.e[0]) * r;
  const alongN = B.n[0] + (B.n[1] - B.n[0]) * r;
  const e = edge === "w" ? B.e[0] + INSET : edge === "e" ? B.e[1] - INSET : alongE;
  const n = edge === "s" ? B.n[0] + INSET : edge === "n" ? B.n[1] - INSET : alongN;
  const hdg = (Math.atan2(CENTRE.e - e, CENTRE.n - n) * 180) / Math.PI;
  return { e, n, h: CRASH.spawnH, hdg };
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export interface Crash {
  step(dtMs: number): void;
  /** 0..1 scatter of the craft; 0 once respawned or when motion is reduced. */
  readonly boom: number;
  /** 0..1 black cover over the screen. */
  readonly cover: number;
  /** Before the respawn: the craft is gone and may not fly or be sent. */
  down(): boolean;
  /** After the respawn, while the autopilot flies in. */
  auto(): boolean;
  done(): boolean;
}

export function createCrash(calm: boolean, onRespawn: () => void): Crash {
  let t = 0;
  let fired = false;
  const respawnAt = calm ? CRASH.calm : CRASH.respawn;
  const c: Crash = {
    step(dtMs) {
      t += Math.max(0, dtMs);
      if (!fired && t >= respawnAt) {
        fired = true;
        onRespawn();
      }
    },
    get boom() {
      if (calm || t >= respawnAt) return 0;
      const x = Math.min(1, t / CRASH.boom);
      return 1 - (1 - x) * (1 - x);
    },
    get cover() {
      if (calm) return t < respawnAt ? 1 : 0;
      return t < respawnAt ? smooth((t - CRASH.coverAt) / CRASH.cover) : 1 - smooth((t - respawnAt) / CRASH.fadeIn);
    },
    down: () => t < respawnAt,
    auto: () => t >= respawnAt && t < respawnAt + CRASH.auto,
    done: () => t >= respawnAt + CRASH.auto,
  };
  return c;
}

export interface CrashOverlay {
  set(cover: number, phase: "down" | "auto"): void;
  /** Eases out whatever is showing, then removes it. */
  release(): void;
}

/** Black DOM veil over the canvas (aria-hidden) plus an "Autopilot" line while the controls are away. */
export function createOverlay(calm: boolean): CrashOverlay {
  const veil = document.createElement("div");
  veil.setAttribute("aria-hidden", "true");
  veil.dataset.crash = "down";
  veil.style.cssText = "position:fixed;inset:0;z-index:60;pointer-events:none;background:#000;opacity:0";
  let note: HTMLElement | null = null;
  let shown = -1;
  let gone = false;
  document.body.append(veil);
  const drop = () => {
    veil.remove();
    note?.remove();
  };
  return {
    set(cover, phase) {
      if (gone) return;
      const o = Math.round(cover * 200) / 200;
      if (o !== shown) {
        shown = o;
        veil.style.opacity = String(o);
      }
      if (veil.dataset.crash !== phase) veil.dataset.crash = phase;
      if (phase === "auto" && !note) {
        const el = (note = document.createElement("p"));
        el.textContent = "Autopilot";
        el.setAttribute("role", "status");
        el.style.cssText = "position:fixed;left:50%;bottom:1.5rem;transform:translateX(-50%);margin:0;z-index:50;pointer-events:none;color:#fff;background:rgba(20,20,24,.72);backdrop-filter:blur(6px);font:inherit;font-size:15px;font-weight:600;letter-spacing:.01em;padding:.5em 1.1em;border-radius:1.2em";
        document.body.append(el);
      }
    },
    release() {
      if (gone) return;
      gone = true;
      note?.remove();
      if (calm || shown <= 0) return drop();
      veil.style.transition = "opacity .35s ease";
      veil.style.opacity = "0";
      window.setTimeout(drop, 400);
    },
  };
}
