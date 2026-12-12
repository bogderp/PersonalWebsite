import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { pageDust } from "./dust";
import { gauss, mulberry } from "../rand";
import { MODE, Writer } from "../writer";
import { consoleBuild } from "./pillars";
import { mergeBuild, systemBuild } from "./models";
import { composite, GRID } from "./composite";

// The module owns its seeds, so agents and agent-paths keep identical node and dust points and morph in place.
type V = [number, number, number];

const planner: V = [0, 1.25, 0.3];
const user: V = [-3.6, 2.4, 0];
const out: V = [3.6, 2.4, 0];
const memory: V = [0, -3.4, -0.4];
const TOOLS = 6;
const tools: V[] = Array.from({ length: TOOLS }, (_, k) => {
  const t = k / (TOOLS - 1) - 0.5;
  return [t * 6.6, -1.9 - Math.cos(t * Math.PI) * 0.5, Math.sin(t * Math.PI) * 0.8];
});

export interface StagePath {
  stage: number;
  a: V;
  b: V;
  w: number;
}

/** Task to ship and back round the loop; the 8 stages the `agent-paths` focus walks through. */
export const STAGE_PATHS: StagePath[] = [
  { stage: 1, a: user, b: planner, w: 1.3 },
  { stage: 2, a: planner, b: memory, w: 1 },
  ...tools.map((t): StagePath => ({ stage: 3, a: planner, b: t, w: 1 })),
  ...tools.map((t): StagePath => ({ stage: 4, a: t, b: memory, w: 0.6 })),
  ...tools.map((t): StagePath => ({ stage: 5, a: t, b: planner, w: 0.7 })),
  { stage: 6, a: planner, b: out, w: 1.3 },
  { stage: 7, a: out, b: memory, w: 0.9 },
  { stage: 8, a: memory, b: user, w: 0.9 },
];
export const STAGES = 8;

/** The shader's `bezier()`, so SEQUENCE points can sit on the curve their head runs along. */
export function pathPoint(a: V, b: V, s: number): V {
  const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const cx = d[1], cy = -d[0];
  const sl = Math.hypot(cx, cy) + 0.0001;
  const side: V = [cx / sl, cy / sl, 0];
  const c: V = [0, 1, 2].map((i) => (a[i]! + b[i]!) / 2 + side[i]! * len * 0.18 + (i === 2 ? len * 0.12 : 0)) as V;
  const t = 1 - s;
  return [0, 1, 2].map((i) => t * t * a[i]! + 2 * t * s * c[i]! + s * s * b[i]!) as V;
}

const view = { w: 8.2, h: 7, spin: 0, tilt: 0, pitch: 0.1, drag: true, swing: 0.35 };
const portrait = { h: 7.4 };

function buildGraph(n: number, paths: boolean, focus: number | undefined): Formation {
  const rn = mulberry(5);
  const re = mulberry(6);
  const rd = mulberry(7);
  const w = new Writer(n);
  const dustN = Math.floor(n * 0.07);
  const sphere = (c: V, rad: number, hue: number, bright: number, shell: boolean) => {
    const th = rn() * 6.283;
    const ph = Math.acos(2 * rn() - 1);
    const rr = shell ? rad : rad * Math.cbrt(rn());
    w.put(c[0] + rr * Math.sin(ph) * Math.cos(th), c[1] + rr * Math.cos(ph), c[2] + rr * Math.sin(ph) * Math.sin(th), hue, bright);
  };
  const ring = (c: V, rad: number, hue: number, bright: number, thick: number) => {
    const a = rn() * 6.283;
    const x = Math.cos(a) * rad + gauss(rn) * thick;
    const y0 = Math.sin(a) * rad + gauss(rn) * thick;
    w.put(c[0] + x, c[1] + y0 * 0.35, c[2] + y0, hue, bright, MODE.ORBIT, rn(), c[0], c[1], c[2]);
  };
  const budget = n - dustN;
  const nodeN = Math.floor(budget * 0.34);
  for (let k = 0; k < nodeN; k++) {
    const q = rn();
    if (q < 0.16) sphere(planner, 0.42, 0.94 + rn() * 0.06, 0.45, rn() < 0.7);
    else if (q < 0.36) ring(planner, 0.95, 0.0, 0.7, 0.03);
    else if (q < 0.44) ring(planner, 1.3, 0.6, 0.35, 0.05);
    else if (q < 0.78) {
      const t = tools[Math.floor(rn() * TOOLS)]!;
      if (rn() < 0.55) sphere(t, 0.2, 0.08 + rn() * 0.08, 0.85, rn() < 0.5);
      else ring(t, 0.42, 0.3, 0.55, 0.02);
    } else if (q < 0.86) sphere(user, 0.24, 0.5, 0.8, rn() < 0.5);
    else if (q < 0.94) sphere(out, 0.24, 0.0, 0.9, rn() < 0.5);
    else sphere(memory, 0.26, 0.8, 0.7, rn() < 0.5);
  }

  const totalW = STAGE_PATHS.reduce((s, e) => s + e.w, 0);
  const pick = () => {
    let x = re() * totalW;
    for (const e of STAGE_PATHS) {
      x -= e.w;
      if (x <= 0) return e;
    }
    return STAGE_PATHS[0]!;
  };
  const edgeN = budget - nodeN;
  for (let k = 0; k < edgeN; k++) {
    const e = pick();
    const u = re();
    if (paths) {
      const hue = ((e.stage - 1) / STAGES) * 0.9;
      const [x, y, z] = pathPoint(e.a, e.b, u);
      const lit = !focus || e.stage <= focus;
      if (lit) w.put(x, y, z, hue, e.stage === focus ? 0.9 : 0.6, MODE.SEQUENCE, u, e.b[0], e.b[1], e.b[2]);
      else w.put(x, y, z, hue, 0.1, MODE.STATIC);
      continue;
    }
    const flowing = re() < 0.55;
    const ret = e.b === planner;
    w.put(
      e.a[0], e.a[1], e.a[2],
      ret ? 0.9 + re() * 0.1 : re() * 0.12,
      flowing ? 0.85 : 0.18,
      flowing ? MODE.FLOW : MODE.CURVE,
      u,
      e.b[0], e.b[1], e.b[2],
    );
  }
  pageDust(w, rd, n - w.i);
  return w.finish();
}

const agents: FormationDef = {
  view,
  portrait,
  build: (n) => systemBuild(n),
  // dim: the ask copy sits over the field.
  cameras: { ask: { yaw: 0, pitch: 0, zoom: 0.62, pan: [0, 0, 0], dim: 0.5 } },
};

const agentPaths: FormationDef = {
  view,
  portrait,
  // Focus 3 and 6 are the console and merge models (owner); reusing the focus keeps their poster slots.
  build: (n, ctx) => ctx.group === "duo" ? duoBuild(n) : (ctx.focus === 3 ? consoleBuild(n) : ctx.focus === 6 ? mergeBuild(n) : buildGraph(n, true, ctx.focus)),
};

// Checkerboard: console top right, merge graph bottom left (copy fills the other two cells).
function duoBuild(n: number): Formation {
  const s = Math.min(GRID.w / 2 / view.w, GRID.h / 2 / view.h) * 0.95;
  return composite(n, [
    { build: consoleBuild, x: GRID.w / 4, y: GRID.h / 4, s },
    { build: mergeBuild, x: -GRID.w / 4, y: -GRID.h / 4, s },
  ]);
}

export const formations: Partial<Record<FormationId, FormationDef>> = { agents, "agent-paths": agentPaths };
