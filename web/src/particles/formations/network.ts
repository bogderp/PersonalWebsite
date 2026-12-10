import type { FormationId } from "../ids";
import type { Formation, FormationDef } from "../types";
import { MODE, Writer, gauss, mulberry, type Rand } from "../writer";
import { rot, softDust } from "./dust";

const SEED = 4;
const CORE = 64;
const OUTER = 150;
type V3 = [number, number, number];
interface Node {
  p: V3;
  s: number;
}

function coreNodes(r: Rand): Node[] {
  const nodes: Node[] = [];
  for (let k = 0; k < CORE; k++) {
    const y = 1 - (k / (CORE - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const a = k * 2.39996;
    const R = 3 * (0.75 + r() * 0.35);
    nodes.push({ p: [Math.cos(a) * rad * R, y * R * 0.95, Math.sin(a) * rad * R], s: 0.05 + Math.pow(r(), 3) * 0.17 });
  }
  return nodes;
}

// The web keeps the core and adds an outer shell, so zooming out reveals the same network's reach.
function outerNodes(r: Rand): Node[] {
  const nodes: Node[] = [];
  for (let k = 0; k < OUTER; k++) {
    const y = 1 - ((k + 0.5) / OUTER) * 2;
    const rad = Math.sqrt(1 - y * y);
    const a = k * 2.39996 + 1;
    const R = 4.2 + r() * 1.4;
    nodes.push({ p: [Math.cos(a) * rad * R, y * R * 0.95, Math.sin(a) * rad * R], s: 0.04 + Math.pow(r(), 3) * 0.1 });
  }
  return nodes;
}

function link(nodes: Node[], r: Rand, hubs: number): [number, number][] {
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  nodes.forEach((a, i) => {
    const near = nodes
      .map((b, j) => ({ j, d: Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) }))
      .filter((e) => e.j !== i)
      .sort((x, y) => x.d - y.d)
      .slice(0, 2 + Math.floor(r() * 2));
    for (const e of near) {
      const key = i < e.j ? `${i}-${e.j}` : `${e.j}-${i}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([i, e.j]);
      }
    }
  });
  for (let k = 0; k < hubs; k++) {
    const a = Math.floor(r() * nodes.length);
    const b = Math.floor(r() * nodes.length);
    if (a !== b) edges.push([a, b]);
  }
  return edges;
}

function networkBuild(n: number, web: boolean): Formation {
  const r = mulberry(SEED);
  const w = new Writer(n);
  const nodes = coreNodes(r);
  if (web) nodes.push(...outerNodes(mulberry(SEED + 1)));
  const edges = link(nodes, r, web ? 30 : 10);
  const dustN = Math.floor(n * (web ? 0.05 : 0.08));
  const edgeN = Math.floor(n * (web ? 0.76 : 0.36));
  const nodeN = n - dustN - edgeN;
  for (let k = 0; k < nodeN; k++) {
    const nd = nodes[Math.floor(r() * nodes.length)]!;
    const big = nd.s > 0.12;
    const shell = r() < 0.5;
    const rr = shell ? nd.s : nd.s * Math.cbrt(r()) * 0.7;
    const th = r() * 6.283;
    const ph = Math.acos(2 * r() - 1);
    w.put(
      nd.p[0] + rr * Math.sin(ph) * Math.cos(th),
      nd.p[1] + rr * Math.cos(ph),
      nd.p[2] + rr * Math.sin(ph) * Math.sin(th),
      big ? 0.0 : 0.04 + r() * 0.12,
      shell ? 0.75 : 1,
    );
  }
  for (let k = 0; k < edgeN; k++) {
    const [ia, ib] = edges[Math.floor(r() * edges.length)]!;
    const a = nodes[ia]!.p;
    const b = nodes[ib]!.p;
    w.put(
      a[0] + gauss(r) * 0.008,
      a[1] + gauss(r) * 0.008,
      a[2] + gauss(r) * 0.008,
      0.84 + r() * 0.16,
      0.3 + r() * 0.25,
      MODE.DRAW,
      r(),
      b[0],
      b[1],
      b[2],
    );
  }
  const reach = web ? 6.6 : 3.8;
  softDust(w, r, n - w.i, rot(reach * 0.8), rot(reach * 0.8), reach * 0.5, -reach * 0.5);
  return w.finish();
}

export const formations: Partial<Record<FormationId, FormationDef>> = {
  network: {
    view: { w: 7.6, h: 7.6, spin: 0.09, tilt: 0.12, pitch: 0, drag: true, swing: 0 },
    build: (n) => networkBuild(n, false),
  },
  "network-web": {
    view: { w: 12.4, h: 12.4, spin: 0.05, tilt: 0.12, pitch: 0, drag: true, swing: 0 },
    build: (n) => networkBuild(n, true),
  },
};
