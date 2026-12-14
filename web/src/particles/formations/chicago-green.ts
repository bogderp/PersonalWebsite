// Grant and Maggie Daley park cover, the Lakefront Trail and its cyclists, in the same plan metres as chicago.ts.
import { gauss, type Rand } from "../rand";
import { MODE, type Writer } from "../writer";
import { ORIGIN, planToWorld } from "./chicago-frame";

/** Grant Park: west edge on Michigan Avenue, south and north limits (Roosevelt side, Randolph); east edge is Lake Shore Drive. */
export const GRANT = { w: 236, s: -1340, n: 250, drive: 85 };
/** Millennium Park's modelled block, which carries its own lawn and trellis. */
export const MILLENNIUM = { e0: 225, e1: 640, n0: -70, n1: 270 };
/** The trail's metres inland from the shore, and its south and north ends (plan n). */
export const TRAIL = { inland: 32, s: -1640, n: 2100 };
/** Shares of all points. */
export const GREEN_SHARE = { lawn: 0.09, trees: 0.07, paths: 0.008, trail: 0.025 };
const TREE_PTS = 22;
/** A cyclist as [part, metres along the heading, height]: rider, wheels, sparks (modes/bike.ts reads the part). */
const BIKE_PTS: [number, number, number][] = [[0, 0, 2.3], [0, 0, 2.9], [0, 0, 3.5], [1, 1.5, 0.9], [1, -1.5, 0.9], [2, 0, 1.8], [3, 0, 1.8], [4, 0, 1.8]];

export interface GreenCtx {
  n: number;
  r: Rand;
  w: Writer;
  put: (e: number, nn: number, h: number, hue: number, bright: number, mode?: number, u?: number, ax?: number, ay?: number, az?: number) => void;
  shoreE: (nn: number) => number;
  /** Water, a modelled landmark's footprint or a tower's plot: no park cover there. */
  blocked: (e: number, nn: number) => boolean;
  hash: (a: number, b: number, c: number) => number;
}

/** Trail centreline as plan points from south to north, with cumulative arc length. */
export function trailLine(shoreE: (nn: number) => number): { pts: [number, number][]; arc: number[] } {
  const pts: [number, number][] = [];
  for (let nn = TRAIL.s; nn <= TRAIL.n; nn += 25) pts.push([shoreE(nn) - TRAIL.inland, nn]);
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, arc };
}

function at(line: ReturnType<typeof trailLine>, s: number): [number, number, number, number] {
  const { pts, arc } = line;
  let i = 1;
  while (i < arc.length - 1 && arc[i]! < s) i++;
  const [a, b] = [pts[i - 1]!, pts[i]!];
  const t = Math.max(0, Math.min(1, (s - arc[i - 1]!) / (arc[i]! - arc[i - 1]! || 1)));
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / len, (b[1] - a[1]) / len];
}

/** True where park cover may grow: Grant Park less Millennium's block and the fountain's plaza, or the strip along the trail. */
export function greenAt(c: GreenCtx, e: number, nn: number): boolean {
  if (c.blocked(e, nn)) return false;
  const east = c.shoreE(nn) - GRANT.drive;
  const inGrant = e > GRANT.w && e < east && nn > GRANT.s && nn < GRANT.n && !(e < MILLENNIUM.e1 && nn > MILLENNIUM.n0 && nn < MILLENNIUM.n1);
  const inStrip = nn > TRAIL.s && nn < TRAIL.n && e > east && e < c.shoreE(nn) - 8 && Math.abs(e - (c.shoreE(nn) - TRAIL.inland)) > 5;
  return (inGrant && Math.hypot(e - ORIGIN[0], nn - ORIGIN[1]) > 215) || inStrip;
}

/** Lawns, tree canopies, park paths, the trail's ribbon and its cyclists, each from its own share of the points. */
export function buildGreen(c: GreenCtx): { riders: number } {
  const { n, r, w, put } = c;
  const noise = (e: number, nn: number) => {
    const [x, y] = [e / 120, nn / 120];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy];
    const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
    const v = (a: number, b: number) => c.hash(a, b, 5);
    return (v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy;
  };
  const line = trailLine(c.shoreE);
  const total = line.arc.at(-1)!;
  const spot = (): [number, number] => {
    // Area-weighted between Grant Park and the strip; rejected points retry.
    for (let k = 0; k < 60; k++) {
      const grant = r() < 0.78;
      const nn = grant ? GRANT.s + r() * (GRANT.n - GRANT.s) : TRAIL.s + r() * (TRAIL.n - TRAIL.s);
      const east = c.shoreE(nn);
      const e = grant ? GRANT.w + r() * (east - GRANT.drive - GRANT.w) : east - GRANT.drive + r() * (GRANT.drive - 8);
      if (greenAt(c, e, nn)) return [e, nn];
    }
    return [NaN, NaN];
  };

  // Lawns: two greens a noise field apart, so the cover has patches rather than one flat wash.
  const lawnEnd = w.i + Math.floor(n * GREEN_SHARE.lawn);
  while (w.i < lawnEnd && !w.full) {
    const [e, nn] = spot();
    if (Number.isNaN(e)) continue;
    const k = noise(e * 1.7, nn * 1.7);
    put(e, nn, 0, 0, 0.5 + 0.25 * r(), MODE.TINT, 0, 0.16 + 0.1 * k, 0.62 + 0.2 * (1 - k), 0.24 + 0.08 * r());
  }

  // Trees: clustered by a coarse noise field, with rows down the park's west edge, Lake Shore Drive and the trail.
  const treeEnd = w.i + Math.floor(n * GREEN_SHARE.trees);
  const trees: [number, number, number][] = [];
  const free = (e: number, nn: number, gap: number) => !trees.some(([te, tn]) => Math.hypot(te - e, tn - nn) < gap);
  const maxTrees = Math.floor((treeEnd - w.i) / TREE_PTS);
  const row = (e0: (nn: number) => number, s0: number, s1: number, step: number) => {
    for (let nn = s0; nn < s1 && trees.length < maxTrees * 0.35; nn += step) {
      const e = e0(nn) + gauss(r) * 2;
      if (greenAt(c, e, nn) && free(e, nn, 10)) trees.push([e, nn, 0.8 + r() * 0.5]);
    }
  };
  row(() => GRANT.w + 14, GRANT.s, GRANT.n, 20);
  row((nn) => c.shoreE(nn) - GRANT.drive - 6, GRANT.s, GRANT.n, 22);
  row((nn) => c.shoreE(nn) - TRAIL.inland - 11, TRAIL.s, TRAIL.n, 24);
  for (let k = 0; k < maxTrees * 60 && trees.length < maxTrees; k++) {
    const [e, nn] = spot();
    if (Number.isNaN(e) || r() > 0.12 + 0.88 * Math.max(0, noise(e, nn) * 2.6 - 1.15) || !free(e, nn, 22)) continue;
    trees.push([e, nn, 0.8 + r() * 0.7]);
  }
  for (const [te, tn, sz] of trees) {
    const crown = 11 * sz;
    const base = 6 * sz;
    const tone = r();
    for (let k = 0; k < TREE_PTS && w.i < treeEnd && !w.full; k++) {
      const up = r();
      const rad = crown * Math.sqrt(Math.max(0, 1 - (2 * up - 1) ** 2));
      const [de, dn] = [gauss(r) * rad * 0.55, gauss(r) * rad * 0.55];
      put(te + de, tn + dn, base + crown * 1.5 * up, 0, 0.62 + 0.38 * up, MODE.TINT, 0, 0.06 + 0.14 * tone, 0.5 + 0.35 * up - 0.1 * tone, 0.1 + 0.1 * r());
    }
  }
  while (w.i < treeEnd && !w.full) {
    const [e, nn] = spot();
    if (!Number.isNaN(e)) put(e, nn, 6, 0, 0.6, MODE.TINT, 0, 0.1, 0.6, 0.15);
  }

  // Paths: the diagonals out of the fountain's plaza, pale and thin.
  const pathEnd = w.i + Math.floor(n * GREEN_SHARE.paths);
  const gap = Math.max(7, 7 * Math.sqrt(200000 / n));
  for (let a = 0; a < 8 && !w.full; a++) {
    const ang = (a * Math.PI) / 4 + Math.PI / 8;
    for (let d = 215; d < 1100 && w.i < pathEnd; d += gap) {
      const [e, nn] = [ORIGIN[0] + Math.cos(ang) * d, ORIGIN[1] + Math.sin(ang) * d];
      if (greenAt(c, e, nn)) put(e, nn, 0.2, 0, 0.6, MODE.TINT, 0, 0.9, 0.82, 0.58);
    }
  }

  // The trail: a ribbon of warm dots, stratified along its length.
  const trailEnd = w.i + Math.floor(n * GREEN_SHARE.trail);
  const dots = trailEnd - w.i;
  for (let k = 0; k < dots && !w.full; k++) {
    const [e, nn, de, dn] = at(line, ((k + r()) / dots) * total);
    const off = (r() * 2 - 1) * 3;
    put(e + dn * off, nn - de * off, 0.3, 0, 0.5 + 0.15 * r(), MODE.TINT, 0, 0.95, 0.75, 0.4);
  }

  // Cyclists: one chord of the trail each, riding on the right; busiest through the park.
  const riders = Math.max(40, Math.min(360, Math.round(n * 0.0016)));
  for (let k = 0; k < riders && w.i + BIKE_PTS.length <= w.n; k++) {
    let s0 = 0;
    const len = 180 + 90 * r();
    for (let guard = 0; guard < 40; guard++) {
      s0 = r() * (total - len);
      const nn = at(line, s0)[1];
      if (r() < (nn > GRANT.s - 300 && nn < GRANT.n + 100 ? 1 : 0.4)) break;
    }
    const fwd = r() < 0.5;
    const [pe, pn] = at(line, s0 + (fwd ? 0 : len));
    const [qe, qn] = at(line, s0 + (fwd ? len : 0));
    const hl = Math.hypot(qe - pe, qn - pn) || 1;
    const [ue, un] = [(qe - pe) / hl, (qn - pn) / hl];
    const lane = 3.2 + r();
    const [e0, n0] = [pe + un * lane, pn - ue * lane];
    const [x0, , z0] = planToWorld(e0, n0, 0);
    const [x1, , z1] = planToWorld(e0 + ue * hl, n0 + un * hl, 0);
    const key = r();
    for (const [part, along, h] of BIKE_PTS) {
      const [px, py, pz] = planToWorld(e0 + ue * along, n0 + un * along, h);
      w.put(px, py, pz, 0, 1, MODE.BIKE, key, x1 - x0, part * 1e-4, z1 - z0);
    }
  }
  return { riders };
}
