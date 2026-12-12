// Other pilots over /api/sky/ws, drawn as ghost helicopters. Every failure path ends quietly: no throws, no logging.
import { approach, wrapDeg } from "./math";
import { tiltFor, type HeliPose } from "./heli-path";
import { SKY_CLOSE, SKY_COPIES, SKY_DELAY_MS, SKY_DOWN_MS, SKY_HZ, SKY_V, type ClientMsg, type PeerTuple, type SkyEdge } from "./sky-protocol";

export interface SkyPeer extends HeliPose {
  id: number;
  vis: number;
  /** 0..1 crash scatter; the copy holds its last pose while it rises. */
  boom: number;
}
export interface OwnCrash {
  edge: SkyEdge;
  at: [number, number, number];
}
export interface SkyState {
  role: "off" | "view" | "pilot";
  id: number;
  group: number;
}
export interface SkyDeps {
  WebSocket?: typeof WebSocket;
  fetch?: typeof fetch;
  base?: string;
  now?: () => number;
  hidden?: () => boolean;
}
export interface Sky {
  update(nowMs: number, watching: boolean, own: HeliPose | null): readonly (SkyPeer | null)[];
  state(): SkyState;
  /** Called when the server says this client's helicopter crashed. */
  onCrash(cb: (c: OwnCrash) => void): void;
  destroy(): void;
}

const CONNECT_AFTER_MS = 600;
const IDLE_CLOSE_MS = 5000;
const HIDDEN_CLOSE_MS = 5000;
const PING_MS = 15000;
const POSE_MS = 1000 / SKY_HZ;
const RETRY_MS = [2000, 8000];
const STABLE_MS = 10000;
const EXTRAPOLATE_MS = 250;
const OFFSET_DRIFT = 0.001;
const FADE_IN_S = 0.15;
const FADE_OUT_S = 0.25;
const GONE = 0.01;
const RING = 8;
const SLOTS = SKY_COPIES;
const BOOM_S = 0.6;
const EDGES: readonly unknown[] = ["n", "e", "s", "w"];
const MAX_PEERS = 4;

/** Scripted leave: climb clear of the towers, turn east, cross the lake. Plan metres, compass degrees. */
export interface ExitState {
  e: number;
  n: number;
  h: number;
  hdg: number;
  speed: number;
  vz: number;
  bank: number;
  tilt: number;
  /** Seconds since the exit began. */
  t: number;
  /** Ground distance flown since the exit began. */
  dist: number;
}
export const EXIT_H = 480;
export const EXIT_SPEED = 140;
export const EXIT_DIST = 3200;
const EXIT_TURN_SPEED = 70;
export const EXIT_FADE_E = 2600;
export const EXIT_CAP_S = 30;
const EXIT_CLIMB = 30;
const EXIT_TURN = 36;
const EXIT_FADE_S = 0.8;

export const newExit = (): ExitState => ({ e: 0, n: 0, h: 0, hdg: 0, speed: 0, vz: 0, bank: 0, tilt: 0, t: 0, dist: 0 });

export function beginExit(x: ExitState, p: HeliPose, speed: number): ExitState {
  x.e = p.e;
  x.n = p.n;
  x.h = p.h;
  x.hdg = wrapDeg(p.hdg);
  x.speed = Math.min(EXIT_SPEED, Math.max(0, speed));
  x.dist = 0;
  x.vz = 0;
  x.bank = p.bank;
  x.tilt = p.tilt;
  x.t = 0;
  return x;
}

/** Height never drops, so the path clears the city whatever the start. */
export function stepExit(x: ExitState, dt: number): void {
  const turn = Math.max(-EXIT_TURN, Math.min(EXIT_TURN, wrapDeg(90 - x.hdg) * 1.2));
  x.hdg = wrapDeg(x.hdg + turn * dt);
  x.bank = approach(x.bank, Math.max(-22, Math.min(22, turn * 0.7)), 4, dt);
  // Cruise only once pointed roughly east; the turn itself stays tight.
  x.speed = approach(x.speed, Math.abs(wrapDeg(90 - x.hdg)) < 40 ? EXIT_SPEED : EXIT_TURN_SPEED, 0.5, dt);
  x.dist += x.speed * dt;
  const r = (x.hdg * Math.PI) / 180;
  x.e += Math.sin(r) * x.speed * dt;
  x.n += Math.cos(r) * x.speed * dt;
  x.vz = approach(x.vz, Math.max(0, Math.min(EXIT_CLIMB, (EXIT_H - x.h) * 0.5)), 1.2, dt);
  x.h += x.vz * dt;
  x.tilt = tiltFor(x.speed);
  x.t += dt;
}

interface Sample {
  t: number;
  v: [number, number, number, number, number, number];
}
interface Slot {
  id: number;
  present: boolean;
  vis: number;
  /** Local time the crash scatter starts; -1 when not crashing. */
  boomAt: number;
  /** On the scripted leave; `fading` once far enough out. */
  exiting: boolean;
  /** Left behind by our own group switch: a plain fade, not a leaver flying off. */
  stay: boolean;
  fading: boolean;
  ex: ExitState;
  ring: Sample[];
  peer: SkyPeer;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const fin6 = (a: ArrayLike<unknown>, from: number, n: number): boolean => {
  for (let i = from; i < from + n; i++) if (typeof a[i] !== "number" || !Number.isFinite(a[i])) return false;
  return true;
};

export function createSky(deps: SkyDeps = {}): Sky {
  const clock = deps.now ?? (() => performance.now());
  const base = deps.base ?? (typeof location === "undefined" ? "" : location.origin);
  const isHidden = deps.hidden ?? (() => typeof document !== "undefined" && document.hidden);
  let probe: "idle" | "pending" | "ok" | "no" = "idle";
  let off = false;
  let dead = false;
  let ws: WebSocket | null = null;
  let openedAt = 0;
  let attempts = 0;
  let retryAt = 0;
  let wantSince = -1;
  let idleSince = -1;
  let hiddenSince = -1;
  let posing = false;
  let lastPose = -1e9;
  let lastSend = 0;
  let last = -1;
  let offset = NaN;
  let lastRecv = 0;
  let role: SkyState["role"] = "off";
  let myId = 0;
  let group = 0;
  const slots: Slot[] = [];
  for (let i = 0; i < SLOTS; i++) slots.push({ id: -1, present: false, vis: 0, boomAt: -1, exiting: false, stay: false, fading: false, ex: newExit(), ring: [], peer: { id: -1, e: 0, n: 0, h: 0, hdg: 0, bank: 0, tilt: 0, vis: 0, boom: 0 } });
  const out: (SkyPeer | null)[] = [null, null];
  let crashCb: ((c: OwnCrash) => void) | null = null;
  // The server keeps our seat while we're down; a land now would only confuse it.
  let downUntil = 0;

  const startProbe = () => {
    probe = "pending";
    try {
      const f = deps.fetch ?? (typeof fetch === "undefined" ? undefined : fetch.bind(globalThis));
      if (!f) throw new Error("no fetch");
      Promise.resolve(f(`${base}/api/sky`, { cache: "no-store" }))
        .then((r) => (r.ok ? r.json() : null))
        .then((j: unknown) => {
          const o = j as { v?: unknown; open?: unknown } | null;
          probe = o && o.v === SKY_V && o.open === true ? "ok" : "no";
        })
        .catch(() => (probe = "no"));
    } catch {
      probe = "no";
    }
  };

  const clearPeers = () => {
    for (const s of slots) s.present = false;
    role = "off";
    group = 0;
    myId = 0;
  };

  const send = (m: ClientMsg, now: number) => {
    if (ws?.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(m));
      lastSend = now;
    } catch {
      /* the close handler cleans up */
    }
  };

  const onSnap = (m: Record<string, unknown>) => {
    const ts = m.ts;
    if (typeof ts !== "number" || !Number.isFinite(ts) || !Array.isArray(m.peers)) return;
    const recv = clock();
    // Smallest observed transit time is the best clock estimate; it creeps up so a stale low can't stick.
    const cand = recv - ts;
    offset = Number.isNaN(offset) ? cand : Math.min(offset + (recv - lastRecv) * OFFSET_DRIFT, cand);
    lastRecv = recv;
    role = m.role === "pilot" ? "pilot" : "view";
    const moved = typeof m.g === "number" && Number.isFinite(m.g) && group !== 0 && m.g !== group;
    if (typeof m.g === "number" && Number.isFinite(m.g)) group = m.g;
    const seen = new Set<number>();
    for (const raw of (m.peers as unknown[]).slice(0, MAX_PEERS)) {
      if (!Array.isArray(raw) || raw.length !== 7 || !fin6(raw, 0, 7)) continue;
      const p = raw as PeerTuple;
      const id = p[0];
      let s = slots.find((x) => x.id === id);
      if (!s) {
        s = slots.find((x) => x.id < 0);
        // Live peers outrank a leaver: take the exit that has flown longest.
        if (!s) for (const x of slots) if (x.exiting && (!s || x.ex.t > s.ex.t)) s = x;
        if (!s) continue;
        s.id = id;
        s.vis = 0;
        s.boomAt = -1;
        s.ring.length = 0;
      }
      s.exiting = s.fading = s.stay = false;
      seen.add(id);
      s.present = true;
      const tail = s.ring[s.ring.length - 1];
      if (tail && ts <= tail.t) continue;
      s.ring.push({ t: ts, v: [p[1], p[2], p[3], p[4], p[5], p[6]] });
      if (s.ring.length > RING) s.ring.shift();
    }
    for (const s of slots)
      if (!seen.has(s.id)) {
        if (moved && s.present) s.stay = true;
        s.present = false;
      }
  };

  const onCrash = (m: Record<string, unknown>) => {
    const ts = m.ts, ids = m.ids, edge = m.edge, at = m.at;
    if (typeof ts !== "number" || !Number.isFinite(ts) || !Array.isArray(ids) || !Array.isArray(edge) || !Array.isArray(at)) return;
    if (ids.length !== 2 || edge.length !== 2 || at.length !== 3 || !fin6(at, 0, 3)) return;
    const recv = clock();
    // Peers scatter when their delayed copy reaches the crash time; our own screen reacts at once.
    const due = Number.isNaN(offset) ? recv : Math.min(recv + 400, Math.max(recv - 200, ts + offset + SKY_DELAY_MS));
    for (let i = 0; i < 2; i++) {
      const id = ids[i];
      if (typeof id !== "number") continue;
      if (id === myId && myId > 0) {
        if (!EDGES.includes(edge[i])) continue;
        downUntil = recv + SKY_DOWN_MS;
        crashCb?.({ edge: edge[i] as SkyEdge, at: [at[0] as number, at[1] as number, at[2] as number] });
        continue;
      }
      const s = slots.find((x) => x.id === id);
      if (s && s.boomAt < 0) s.boomAt = due;
    }
  };

  const connect = (now: number) => {
    try {
      const Ctor = deps.WebSocket ?? (typeof WebSocket === "undefined" ? undefined : WebSocket);
      if (!Ctor) throw new Error("no websocket");
      const url = `${base.replace(/^http/, "ws")}/api/sky/ws`;
      const sock = new Ctor(url);
      ws = sock;
      openedAt = now;
      sock.onmessage = (ev: MessageEvent) => {
        try {
          if (ws !== sock || typeof ev.data !== "string") return;
          const m = JSON.parse(ev.data) as Record<string, unknown> | null;
          if (!m || typeof m !== "object") return;
          if (m.t === "hi") {
            if (typeof m.id === "number" && Number.isFinite(m.id)) myId = m.id;
          } else if (m.t === "snap") onSnap(m);
          else if (m.t === "crash") onCrash(m);
        } catch {
          /* malformed frame */
        }
      };
      sock.onclose = (ev: CloseEvent) => {
        try {
          if (ws !== sock) return;
          ws = null;
          posing = false;
          clearPeers();
          const code = ev.code;
          if (code === SKY_CLOSE.full || code === SKY_CLOSE.ipCap || code === SKY_CLOSE.origin) {
            off = true;
            return;
          }
          failed(clock());
        } catch {
          off = true;
        }
      };
      sock.onerror = () => {};
    } catch {
      ws = null;
      failed(now);
    }
  };

  const failed = (now: number) => {
    if (now - openedAt > STABLE_MS && openedAt > 0) attempts = 0;
    if (attempts >= RETRY_MS.length) {
      off = true;
      return;
    }
    retryAt = now + RETRY_MS[attempts]!;
    attempts++;
  };

  const hangUp = () => {
    const sock = ws;
    ws = null;
    posing = false;
    clearPeers();
    try {
      sock?.close(1000);
    } catch {
      /* already closed */
    }
  };

  const sample = (s: Slot, t: number, p: SkyPeer) => {
    const r = s.ring;
    const a = r[0];
    if (!a) return;
    let v: Sample["v"] = a.v;
    const lastS = r[r.length - 1]!;
    if (t >= lastS.t) {
      v = lastS.v;
      const prev = r[r.length - 2];
      if (prev && s.present && lastS.t > prev.t) {
        const k = Math.min(t - lastS.t, EXTRAPOLATE_MS) / (lastS.t - prev.t);
        v = [lastS.v[0] + (lastS.v[0] - prev.v[0]) * k, lastS.v[1] + (lastS.v[1] - prev.v[1]) * k, lastS.v[2] + (lastS.v[2] - prev.v[2]) * k, lastS.v[3], lastS.v[4], lastS.v[5]];
      }
    } else if (t > a.t) {
      let i = 1;
      while (r[i]!.t < t) i++;
      const lo = r[i - 1]!, hi = r[i]!;
      const f = (t - lo.t) / (hi.t - lo.t);
      v = [0, 0, 0, 0, 0, 0];
      for (let j = 0; j < 6; j++) v[j] = j === 3 ? lo.v[3] + wrapDeg(hi.v[3] - lo.v[3]) * f : lo.v[j]! + (hi.v[j]! - lo.v[j]!) * f;
    }
    p.e = v[0];
    p.n = v[1];
    p.h = v[2];
    p.hdg = wrapDeg(v[3]);
    p.bank = v[4];
    p.tilt = v[5];
  };

  return {
    update(nowMs, watching, own) {
      try {
        if (dead) return out;
        const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, (nowMs - last) / 1000));
        last = nowMs;
        if (!off && probe === "idle" && (watching || own)) startProbe();
        if (probe === "no") off = true;
        if (off) {
          if (ws) hangUp();
          for (const s of slots) s.present = false;
        } else {
          const want = watching || !!own;
          const hid = isHidden();
          if (want) idleSince = -1;
          else if (idleSince < 0) idleSince = nowMs;
          if (hid) {
            if (hiddenSince < 0) hiddenSince = nowMs;
          } else hiddenSince = -1;
          wantSince = want ? (wantSince < 0 ? nowMs : wantSince) : -1;
          if (ws) {
            const idle = idleSince >= 0 && nowMs - idleSince >= IDLE_CLOSE_MS;
            const away = hiddenSince >= 0 && nowMs - hiddenSince >= HIDDEN_CLOSE_MS;
            if (idle || away) {
              hangUp();
              attempts = 0;
              retryAt = 0;
            }
          } else if (probe === "ok" && want && !hid && nowMs - wantSince >= CONNECT_AFTER_MS && nowMs >= retryAt) connect(nowMs);
          if (ws?.readyState === 1) {
            if (own && Number.isFinite(own.e + own.n + own.h + own.hdg + own.bank + own.tilt)) {
              if (nowMs - lastPose >= POSE_MS) {
                lastPose = nowMs;
                posing = true;
                send({ t: "pose", p: [r1(own.e), r1(own.n), r1(own.h), r1(own.hdg), r1(own.bank), r1(own.tilt)] }, nowMs);
              }
            } else if (!own) {
              if (posing && nowMs < downUntil) {
                // Down after a crash: no land, no pose.
              } else if (posing) {
                posing = false;
                send({ t: "land" }, nowMs);
              } else if (nowMs - lastSend >= PING_MS) send({ t: "ping" }, nowMs);
            }
          }
        }
        const renderBase = nowMs - (Number.isNaN(offset) ? 0 : offset) - SKY_DELAY_MS;
        for (let i = 0; i < SLOTS; i++) {
          const s = slots[i]!;
          if (s.id >= 0) {
            const tail = s.ring[s.ring.length - 1];
            const rt = s.present || !tail ? renderBase : Math.min(renderBase, tail.t);
            if (s.boomAt < 0 && !s.present && !s.exiting && !s.stay && s.vis >= GONE && s.ring.length) {
              const a = s.ring[s.ring.length - 2], b = s.ring[s.ring.length - 1]!;
              const sp = a && b.t > a.t ? (Math.hypot(b.v[0] - a.v[0], b.v[1] - a.v[1]) * 1000) / (b.t - a.t) : 0;
              beginExit(s.ex, s.peer, sp);
              s.exiting = true;
              s.fading = false;
            }
            const boom = s.boomAt < 0 ? 0 : Math.min(1, Math.max(0, (nowMs - s.boomAt) / 1000 / BOOM_S));
            // A crashing copy stays fully drawn while it scatters; the shader fades its points.
            const to = s.present || s.boomAt >= 0 || (s.exiting && !s.fading) ? 1 : 0;
            s.vis += (to - s.vis) * (1 - Math.exp(-dt / (to ? FADE_IN_S : s.exiting ? EXIT_FADE_S : FADE_OUT_S)));
            // A crash freezes the exit pose; the boom plays from there.
            if (s.exiting && s.boomAt < 0) {
              stepExit(s.ex, dt);
              if (s.ex.e > EXIT_FADE_E || s.ex.dist > EXIT_DIST || s.ex.t > EXIT_CAP_S) s.fading = true;
            }
            if ((!s.present && !s.exiting && s.vis < GONE) || (s.fading && s.vis < GONE) || boom >= 1) {
              s.id = -1;
              s.vis = 0;
              s.boomAt = -1;
              s.exiting = s.fading = s.stay = false;
              s.ring.length = 0;
            } else {
              if (s.exiting) {
                const x = s.ex, p = s.peer;
                p.e = x.e;
                p.n = x.n;
                p.h = x.h;
                p.hdg = x.hdg;
                p.bank = x.bank;
                p.tilt = x.tilt;
              } else sample(s, rt, s.peer);
              s.peer.id = s.id;
              s.peer.vis = s.vis;
              s.peer.boom = boom;
            }
          }
          out[i] = s.id >= 0 && s.ring.length ? s.peer : null;
        }
      } catch {
        /* a bad frame must not reach the render loop */
      }
      return out;
    },
    state: () => ({ role, id: myId, group }),
    onCrash(cb) {
      crashCb = cb;
    },
    destroy() {
      dead = true;
      hangUp();
      for (const s of slots) s.present = false;
      out[0] = out[1] = null;
    },
  };
}
