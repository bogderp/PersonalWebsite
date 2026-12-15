// Navy Pier show: a script per show number, played on FW_SLOTS GPU launch slots (modes/firework.ts).
// Programmes start on wall-clock multiples of SHOW_PERIOD_S, so every visitor sees the same sky.
// Shells never stop: each period opens, runs a middle, builds to one finale and a coda, then carries on.
import { mulberry, type Rand } from "./rand";

export const FW_SLOTS = 16;
/** Points per star: its head, then samples trailing it along its path. */
export const FW_TRAIL = 8;
/** Uniform floats per slot (four vec4). */
export const FW_STRIDE = 16;
export const SHOW_PERIOD_S = 480;
/** The tour books the watch this long before a show, so it can finish its leg and get there. */
export const SHOW_LEAD_S = 12;
export const OPEN_END = 13;
export const FINALE_AT = 58;
export const CODA_AT = 71;
/** The coda's last shell has burned out; the finale watch ends here. */
export const SHOW_END = 84;
/** The closing shell burns out this long before the next period's first shell. */
export const CLOSE_GAP = 0.5;

export const KINDS = ["peony", "chrysanthemum", "willow", "brocade", "palm", "crossette", "ring", "strobe", "crackle"] as const;
export type Kind = (typeof KINDS)[number];

/** Star colours: gold, silver, red, blue, green, magenta, orange, aqua. */
export const PALETTE: readonly (readonly [number, number, number])[] = [
  [1.0, 0.7, 0.3],
  [0.9, 0.93, 1.0],
  [1.0, 0.2, 0.17],
  [0.25, 0.45, 1.0],
  [0.25, 1.0, 0.4],
  [0.95, 0.25, 0.9],
  [1.0, 0.45, 0.12],
  [0.3, 0.9, 1.0],
];
const GOLD = 0, SILVER = 1, RED = 2, BLUE = 3, GREEN = 4, MAGENTA = 5, ORANGE = 6, AQUA = 7;
const BRIGHT = [RED, BLUE, GREEN, MAGENTA, AQUA, SILVER, ORANGE];
export const FLAG = { strobe: 1, crackle: 2, change: 4, glitter: 8 } as const;

/** One shell. Lengths are in R, the formation's reference star reach; times in seconds. */
export interface Shell {
  kind: Kind;
  /** Launch time from the show's start, and the slot it fires from. */
  t: number;
  slot: number;
  seed: number;
  rise: number;
  height: number;
  lean: [number, number];
  speed: number;
  drag: number;
  grav: number;
  life: number;
  /** How far behind its head a star's last trail sample runs. */
  trail: number;
  head: number;
  tail: number;
  /** Contrasting centre colour, or -1. */
  pistil: number;
  flags: number;
}

type Phys = { reach: [number, number]; drag: number; grav: number; life: [number, number]; trail: number };
const PHYS: Record<Kind, Phys> = {
  peony: { reach: [0.6, 0.9], drag: 2.4, grav: 0.3, life: [2.2, 2.9], trail: 0.22 },
  chrysanthemum: { reach: [0.65, 0.95], drag: 2.1, grav: 0.3, life: [2.6, 3.3], trail: 0.5 },
  willow: { reach: [0.55, 0.8], drag: 1.5, grav: 0.32, life: [5, 6.5], trail: 1.3 },
  brocade: { reach: [0.75, 1.0], drag: 1.8, grav: 0.4, life: [3.8, 4.6], trail: 0.85 },
  palm: { reach: [0.8, 1.05], drag: 1.7, grav: 0.38, life: [3, 3.6], trail: 0.55 },
  crossette: { reach: [0.45, 0.6], drag: 2.2, grav: 0.3, life: [2.6, 3.2], trail: 0.25 },
  ring: { reach: [0.6, 0.85], drag: 2.4, grav: 0.25, life: [2.2, 2.8], trail: 0.15 },
  strobe: { reach: [0.55, 0.8], drag: 2.3, grav: 0.22, life: [3.2, 4], trail: 0.06 },
  crackle: { reach: [0.55, 0.8], drag: 2.2, grav: 0.3, life: [2.4, 3], trail: 0.35 },
};

const pick = <T>(r: Rand, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const span = (r: Rand, [a, b]: readonly [number, number]) => a + (b - a) * r();

/** A shell of `kind` with its physics and colours rolled from `r`; finale shells rise faster and burn shorter. */
export function shell(kind: Kind, r: Rand, finale: boolean): Shell {
  const p = PHYS[kind];
  const reach = span(r, p.reach) * (finale ? 0.85 : 1);
  const life = span(r, p.life) * (finale && kind !== "willow" && kind !== "brocade" ? 0.8 : 1);
  let head = pick(r, BRIGHT);
  let tail = r() < 0.45 ? pick(r, [GOLD, ORANGE]) : head;
  let pistil = -1;
  let flags = 0;
  switch (kind) {
    case "willow":
      head = tail = GOLD;
      flags = FLAG.glitter;
      break;
    case "brocade":
      head = r() < 0.7 ? GOLD : SILVER;
      tail = GOLD;
      flags = FLAG.glitter;
      break;
    case "palm":
      head = r() < 0.6 ? GOLD : head;
      tail = GOLD;
      break;
    case "strobe":
      head = tail = r() < 0.75 ? SILVER : head;
      flags = FLAG.strobe;
      break;
    case "crackle":
      head = r() < 0.6 ? GOLD : SILVER;
      tail = GOLD;
      flags = FLAG.crackle | FLAG.glitter;
      break;
    case "chrysanthemum":
      if (r() < 0.4) flags |= FLAG.glitter;
      break;
  }
  if ((kind === "peony" || kind === "chrysanthemum" || kind === "ring") && r() < 0.4) pistil = pick(r, BRIGHT.filter((c) => c !== head));
  if ((kind === "peony" || kind === "chrysanthemum") && r() < 0.25) flags |= FLAG.change;
  return {
    kind,
    t: 0,
    slot: 0,
    seed: r(),
    rise: finale ? 1.2 + 0.6 * r() : 1.8 + 0.8 * r(),
    height: finale ? 1.3 + 1.2 * r() : kind === "willow" || kind === "brocade" ? 2.1 + 0.4 * r() : 1.7 + 0.7 * r(),
    lean: [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3],
    speed: reach * p.drag,
    drag: p.drag,
    grav: p.grav,
    life,
    trail: p.trail * (0.85 + 0.3 * r()),
    head,
    tail,
    pistil,
    flags,
  };
}

/** When a shell's last trail sample has burned out. */
export const shellEnd = (s: Shell) => s.t + s.rise + s.life + s.trail + 0.2;

/** Launch slots as a pool: each takes one shell at a time; `from`/`to` limit which slots a phase may use. */
function slots() {
  const busy = new Array<number>(FW_SLOTS).fill(-Infinity);
  return (s: Shell, r: Rand, out: Shell[], from = 0, to = FW_SLOTS) => {
    const free: number[] = [];
    for (let k = from; k < to; k++) if (busy[k]! <= s.t) free.push(k);
    if (!free.length) return false;
    s.slot = pick(r, free);
    busy[s.slot] = shellEnd(s);
    out.push(s);
    return true;
  };
}

const memo = new Map<number, Shell[]>();

/** Period `n`'s script: opening volleys, a middle playing every kind, the finale, hanging willows, then middle to the period's end. */
export function showScript(n: number): Shell[] {
  const hit = memo.get(n);
  if (hit) return hit;
  const r = mulberry((n * 2654435761) >>> 0 || 1);
  const out: Shell[] = [];
  const fire = slots();
  const at = (t: number, kind: Kind, finale = false, from?: number, to?: number) => {
    const s = shell(kind, r, finale);
    s.t = t;
    // Everything burns out inside the period, so consecutive scripts never share a slot.
    if (shellEnd(s) > SHOW_PERIOD_S) return null;
    return fire(s, r, out, from, to) ? s : null;
  };
  // Opening: a lone shell, two answers, then a matched salvo.
  at(0.2, "peony");
  at(2.6, "chrysanthemum");
  at(5.2, "ring");
  at(5.5, "peony");
  at(8, "palm");
  const salvo = shell("peony", r, false);
  for (const dt of [0, 0.25, 0.5]) {
    const s = at(10.5 + dt, "peony");
    if (s) [s.head, s.tail, s.pistil] = [salvo.head, salvo.tail, salvo.pistil];
  }
  // Middle: a shuffled deck so every kind plays, sometimes in pairs.
  let deck: Kind[] = [];
  for (let t = OPEN_END + 0.5; t < FINALE_AT - 2; t += 1.3 + 1.4 * r()) {
    if (!deck.length) deck = [...KINDS].sort(() => r() - 0.5);
    const kind = deck.pop()!;
    at(t, kind);
    if (r() < 0.3) at(t + 0.2, kind);
  }
  // Finale: salvos quicken toward the end; slots past FW_SLOTS - 3 stay free for the coda.
  const mix: Kind[] = ["peony", "peony", "chrysanthemum", "crackle", "strobe", "palm", "crossette", "ring", "brocade"];
  for (let t = FINALE_AT; t < CODA_AT - 0.6; ) {
    const k = (t - FINALE_AT) / (CODA_AT - FINALE_AT);
    const count = 2 + Math.floor(r() * (2 + 2 * k));
    for (let i = 0; i < count; i++) at(t + i * 0.08, pick(r, mix), true, 0, FW_SLOTS - 3);
    t += 0.55 - 0.3 * k + 0.15 * r();
  }
  for (const [dt, kind] of [[0.3, "willow"], [0.9, "brocade"], [1.6, "willow"]] as const) at(CODA_AT + dt, kind, false, FW_SLOTS - 3, FW_SLOTS);
  for (let t = CODA_AT + 3; t < SHOW_PERIOD_S - 8; t += 1.3 + 1.4 * r()) {
    if (!deck.length) deck = [...KINDS].sort(() => r() - 0.5);
    const kind = deck.pop()!;
    at(t, kind);
    if (r() < 0.3) at(t + 0.2, kind);
  }
  const last = shell("willow", r, false);
  last.t = SHOW_PERIOD_S - CLOSE_GAP - (shellEnd(last) - last.t);
  fire(last, r, out);
  memo.set(n, out);
  if (memo.size > 4) memo.delete(memo.keys().next().value!);
  return out;
}

/** One kind on repeat across the barges, for reviewing a single effect. */
export function soloScript(kind: Kind): Shell[] {
  const r = mulberry(KINDS.indexOf(kind) + 7);
  const out: Shell[] = [];
  const fire = slots();
  for (let t = 0.2; t < SHOW_PERIOD_S - 12; t += 3) {
    const s = shell(kind, r, false);
    s.t = t;
    fire(s, r, out);
  }
  return out;
}

export type Phase = "idle" | "soon" | "open" | "middle" | "finale" | "coda";

/** Where shows sit on the clock: show n starts at anchor + n * period. `solo` swaps the script for one kind. */
export interface ShowClock {
  anchor: number;
  solo?: Kind;
  /** No shells at all (`?fireworks=off`). */
  off?: boolean;
}

export interface ShowState {
  n: number;
  /** Seconds since the show started (negative in the lead). */
  t: number;
  phase: Phase;
  /** Programme time when the finale and coda are over. */
  end: number;
  script: Shell[];
}

const scriptOf = (n: number, c: ShowClock) => (c.solo ? soloScript(c.solo) : showScript(n));

export function showAt(clock: number, c: ShowClock): ShowState {
  const rel = clock - c.anchor;
  if (c.off) return { n: -1, t: rel, phase: "idle", end: 0, script: [] };
  // Before the anchor (a forced show's lead) the first programme is "soon".
  const n = Math.max(0, Math.floor(rel / SHOW_PERIOD_S));
  const t = rel - n * SHOW_PERIOD_S;
  const phase: Phase = t < 0 ? "soon" : t < OPEN_END ? "open" : t < FINALE_AT ? "middle" : t < CODA_AT ? "finale" : t < SHOW_END ? "coda" : "middle";
  return { n, t, phase, end: SHOW_END, script: scriptOf(n, c) };
}

/** `?fireworks=` values: now (a show one lead away), finale (the lead before its finale), or a kind on repeat. */
export const FORCE_VALUES = ["now", "finale", ...KINDS] as const;

/** `lead` is the run-up before the show; a live Studio pick passes 0 so it starts at once. */
export function forcedClock(v: string | null, now: number, lead = SHOW_LEAD_S): ShowClock | null {
  if (v === "now") return { anchor: now + lead };
  if (v === "finale") return { anchor: now + (lead ? lead + 4 : 0) - FINALE_AT };
  if ((KINDS as readonly string[]).includes(v ?? "")) return { anchor: now + lead, solo: v as Kind };
  return null;
}

/** Writes each slot's live shell at show time `t` into `out` (FW_STRIDE floats a slot); idle slots get kind 0. */
export function packSlots(script: readonly Shell[], t: number, out: Float32Array) {
  out.fill(0);
  for (const s of script) {
    if (s.t > t || t >= shellEnd(s)) continue;
    const o = s.slot * FW_STRIDE;
    out.set([t - s.t, KINDS.indexOf(s.kind) + 1, s.seed, s.height, s.rise, s.lean[0], s.lean[1], s.trail, s.speed, s.drag, s.grav, s.life, s.head, s.tail, s.pistil + 1, s.flags], o);
  }
}

/** The palette as a GLSL array, so the shader and the script share one table. */
export const paletteGlsl = () => `const vec3 FW_PAL[${PALETTE.length}] = vec3[${PALETTE.length}](${PALETTE.map((c) => `vec3(${c.map((x) => x.toFixed(3)).join(", ")})`).join(", ")});`;
