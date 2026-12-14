// Fly-through camera: a random route past a formation's landmarks, in formation-local units.
// Keys are (time, eye, aim); both are sampled with a time-parameterised Catmull-Rom so speed stays smooth.
import type { HeliLoop } from "./heli-path";
import type { Metres } from "./frame";
import type { Rand } from "./rand";

export type V3 = [number, number, number];

export interface Landmark {
  key: string;
  /** Point the camera aims at while passing. */
  at: V3;
  /** Eye height (local y) and horizontal offset of the pass, so the route skirts it rather than piercing it. */
  eyeY: number;
  reach: number;
  /** A front worth seeing (owner: the Art Institute's lions, never top-down): passes stay within `arc` degrees of `dir`. */
  face?: Face;
  /** The tour tag: name, roof centre for its T, points on the building's mass (highest first) for side leaders, cited height. */
  label?: { name: string; top: V3; body: V3[]; sub?: string };
}

export interface Face {
  /** Local (x, z) unit vector from the landmark toward where the camera should be. */
  dir: [number, number];
  arc: number;
  passes: Pass[];
}

/** A stop with no landmark to pass: hold still from one vantage and watch `aim` (Navy Pier's fireworks). */
export interface Watch {
  key: string;
  aim: V3;
  vantages: V3[];
  /** Hold length range, seconds. */
  hold: [number, number];
}

/** A tower as an upright cylinder (local units), which pass and transit keys lift over rather than sit inside. */
export interface Solid {
  x: number;
  z: number;
  r: number;
  top: number;
}

export interface FlightSpec {
  landmarks: Landmark[];
  watch?: Watch;
  solids?: Solid[];
  /** The same towers as seen, for the banner's sightline test. */
  screens?: Solid[];
  /** Height for long transits, above the filler blocks. */
  cruise: number;
  /** Lowest eye height the spline may dip to. */
  floor: number;
  perRoute: number;
  /** Stops a route may open on; the fly-in reads best onto tall or bright things (owner). */
  openers?: string[];
  /** One opener a route starts on at `odds` (watch vantage `from`); the rest share what is left. */
  favourite?: { key: string; from?: number; odds: number };
  /** Local units to plan metres, for the ?debug readout and ?pilot. */
  metres?: Metres;
  /** Tappable helicopter: its lap and a hit radius in metres. */
  heli?: { loop: HeliLoop; r: number };
  /** Distance at which the next stop is half as likely as one next door, so routes wander rather than ping-pong. */
  near: number;
}

interface Key {
  t: number;
  eye: V3;
  aim: V3;
  /** Landmark this key approaches or passes. */
  lm?: string;
  /** 0 while watching: the portrait pull-back would put a far-aimed eye a kilometre behind its vantage. */
  pull?: number;
  /** Hold key: its tangent is the slow drift between hold keys, so the spline settles instead of overshooting. */
  still?: boolean;
}

export type Pass = "swing" | "orbit" | "push" | "crane" | "truck" | "top" | "watch";

export interface Stop {
  key: string;
  pass: Pass;
  /** Watch vantage index. */
  from?: number;
  t0: number;
  t1: number;
}

export interface Flight {
  spec: FlightSpec;
  rand: Rand;
  keys: Key[];
  /** Last COOL stops, newest first: the first RECENT are barred, the rest cooling down. */
  recent: string[];
  lastAt: V3 | null;
  /** Landmark keys in visit order, for tests and the e2e probe. */
  route: string[];
  stops: Stop[];
  /** Stops picked ahead of time (planStops), taken before any new pick. */
  queue: Planned[];
}

const ENTRY_S = 5;
/** Stops a route must clear before revisiting, so it moves on from a cluster instead of circling it. */
const RECENT = 6;
/** After that, a stop's odds climb back quadratically over this many stops (owner: no quick returns). */
const COOL = 12;
/** Orbit sweep rate (deg/s); the calm tour the owner approved turned at about 30. */
const ORBIT_DEG_S = 26;
const PASSES: Pass[] = ["swing", "orbit", "orbit", "push", "crane", "truck", "top"];

export function startFlight(spec: FlightSpec, eye: V3, aim: V3, rand: Rand, queue: Planned[] = []): Flight {
  const f: Flight = { spec, rand, keys: [{ t: 0, eye, aim }], recent: [], lastAt: null, route: [], stops: [], queue: [...queue] };
  extend(f);
  return f;
}

export interface Planned {
  key: string;
  at: V3;
  lm?: Landmark;
  from?: number;
  /** A booked watch holds until this flight time (bookWatch). */
  until?: number;
}
type Cand = Planned;
type Picker = Pick<Flight, "spec" | "rand" | "recent" | "lastAt">;

/** The first `count` stops of a route, picked before the flight starts so their detail can be built ahead. */
export function planStops(spec: FlightSpec, rand: Rand, count: number): Planned[] {
  const p: Picker = { spec, rand, recent: [], lastAt: null };
  const out: Planned[] = [];
  while (out.length < count) {
    const c = pickStop(p);
    out.push(c);
    p.recent = [c.key, ...p.recent].slice(0, COOL);
    p.lastAt = c.at;
  }
  return out;
}

/** Next stop, weighted to ones near the last; the watch is never picked, only booked around a show (bookWatch). */
function pickStop(f: Picker & { queue?: Planned[] }): Cand {
  const q = f.queue?.shift();
  if (q) return q;
  const { spec, rand } = f;
  const all: Cand[] = spec.landmarks.map((l) => ({ key: l.key, at: l.at, lm: l }));
  const fav = !f.lastAt && spec.favourite && rand() < spec.favourite.odds ? all.find((c) => c.key === spec.favourite!.key && c.from === spec.favourite!.from) : undefined;
  if (fav) return fav;
  const open = !f.lastAt && spec.openers ? all.filter((c) => spec.openers!.includes(c.key)) : [];
  // Small specs (tests, a short tour) bar fewer, so the pool never empties.
  const bar = Math.min(RECENT, new Set(all.map((c) => c.key)).size - 1);
  const pool = open.length ? open : all.filter((c) => { const i = f.recent.indexOf(c.key); return i < 0 || i >= bar; });
  const cool = (k: string) => { const i = f.recent.indexOf(k); return i < 0 ? 1 : ((i + 1) / COOL) ** 2; };
  const from = f.lastAt;
  const w = pool.map((c) => cool(c.key) * (from ? 1 / (1 + (Math.hypot(c.at[0] - from[0], c.at[2] - from[2]) / spec.near) ** 3) : 1));
  let r = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]!) <= 0) return pool[i]!;
  return pool[pool.length - 1]!;
}

type Shot = { dt: number; eye: V3; aim: V3; pull?: number; still?: boolean }[];

/** Keys of one pass, times relative to its first key. (dx,dz) is the travel heading, (sx,sz) the side it passes on. */
function shoot(pass: Pass, l: Landmark, dx: number, dz: number, sx: number, sz: number, rand: Rand): Shot {
  const arc = l.face ? (l.face.arc * Math.PI) / 180 : 0;
  const d = l.reach * (0.85 + 0.3 * rand());
  const y = l.eyeY * (0.9 + 0.2 * rand());
  const [ax, ay, az] = l.at;
  // u runs along the heading, v to the passing side.
  const p = (u: number, v: number, h: number): V3 => [ax + dx * u + sx * v, h, az + dz * u + sz * v];
  const at: V3 = [ax, ay, az];
  switch (pass) {
    case "orbit": {
      // A faced landmark keeps the whole sweep within its arc, centred on the front.
      const sweep = arc ? Math.min(((40 + 40 * rand()) * Math.PI) / 180, 2 * arc) : ((60 + 80 * rand()) * Math.PI) / 180;
      const a0 = arc ? -arc + rand() * (2 * arc - sweep) : ((25 + 35 * rand()) * Math.PI) / 180;
      const rise = (rand() - 0.4) * 0.3;
      const dur = (sweep * 180) / Math.PI / ORBIT_DEG_S;
      return [0, 1, 2, 3].map((k) => {
        const a = a0 + (sweep * k) / 3;
        return { dt: (dur * k) / 3, eye: p(-Math.cos(a) * d, Math.sin(a) * d, y * (1 + (rise * k) / 3)), aim: at };
      });
    }
    case "push":
      // Slow dolly in, slightly off-axis so it never pierces the landmark.
      return [
        { dt: 0, eye: p(-2 * d, 0.35 * d, y * 1.15), aim: at },
        { dt: 1.8, eye: p(-1.45 * d, 0.38 * d, y), aim: at },
        { dt: 3.6, eye: p(-0.95 * d, 0.42 * d, y * 0.85), aim: at },
      ];
    case "crane":
      return [
        { dt: 0, eye: p(-0.75 * d, 0.8 * d, y * 0.45), aim: at },
        { dt: 1.9, eye: p(-0.55 * d, 0.85 * d, y * 0.95), aim: at },
        { dt: 3.8, eye: p(-0.35 * d, 0.9 * d, y * 1.5), aim: at },
      ];
    case "truck": {
      // Sideways dolly: eye and aim slide together, so the heading barely turns.
      // A faced landmark is framed closer, where the full slide carried it off screen.
      const v = (l.face ? 0.4 : 0.75) * d;
      return [0, 1, 2].map((k) => {
        const s = k - 1;
        return { dt: 1.7 * k, eye: p(-d, -s * v, y), aim: p(0, -s * v * (l.face ? 0.2 : 0.45), ay) };
      });
    }
    case "top": {
      // High and steep with a fixed heading: aim leads the eye, so the frame never spins about the vertical.
      const h = ay + 1.4 * d;
      return [0, 1, 2].map((k) => {
        const u = -0.6 * d + 0.4 * d * k;
        return { dt: 1.8 * k, eye: p(u, 0.15 * d, h), aim: p(u + 0.45 * d, 0.15 * d, ay) };
      });
    }
    default: {
      const a = d * 0.9;
      return [
        { dt: 0, eye: p(-a, d, y), aim: at },
        { dt: 2.4, eye: p(a, d, y), aim: at },
      ];
    }
  }
}

function watchShot(w: Watch, v: V3, rand: Rand): Shot {
  const hold = w.hold[0] + (w.hold[1] - w.hold[0]) * rand();
  let ux = w.aim[0] - v[0];
  let uz = w.aim[2] - v[2];
  const ul = Math.hypot(ux, uz) || 1;
  [ux, uz] = [ux / ul, uz / ul];
  // A slow drift, so the hold reads as a hovering drone rather than a frozen frame.
  const drift = 0.12 * (rand() < 0.5 ? -1 : 1);
  const at = (u: number, s: number): V3 => [v[0] + ux * u - uz * s, v[1], v[2] + uz * u + ux * s];
  return [
    { dt: 0, eye: at(-0.12, -drift), aim: [...w.aim], pull: 0, still: true },
    { dt: hold / 2, eye: at(0, 0), aim: [...w.aim], pull: 0, still: true },
    { dt: hold, eye: at(0.08, drift), aim: [...w.aim], pull: 0, still: true },
  ];
}

/** Lifts `lift` over every solid that the polyline through `path` cuts, so the spline between keys clears it too. */
function clear(spec: FlightSpec, path: V3[], lift: V3[]) {
  for (const s of spec.solids ?? []) {
    let hit = false;
    for (let i = 0; i < path.length && !hit; i++) {
      const a = path[i]!;
      const b = path[i + 1] ?? a;
      for (let k = 0; k <= 8 && !hit; k++) {
        const t = k / 8;
        hit = a[1] + (b[1] - a[1]) * t < s.top && Math.hypot(a[0] + (b[0] - a[0]) * t - s.x, a[2] + (b[2] - a[2]) * t - s.z) < s.r * 2;
      }
    }
    if (hit) for (const e of lift) e[1] = Math.max(e[1], s.top);
  }
}

/** Appends the next `perRoute` stops. */
function extend(f: Flight) {
  const { spec, rand } = f;
  for (let n = 0; n < spec.perRoute; n++) {
    const c = pickStop(f);
    const prev = f.keys[f.keys.length - 1]!;
    const entry = f.keys.length === 1;
    let dx = c.at[0] - prev.eye[0];
    let dz = c.at[2] - prev.eye[2];
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-3) [dx, dz] = [1, 0];
    else [dx, dz] = [dx / dl, dz / dl];
    // Faced landmarks are approached from their front, whatever side the route comes from.
    if (c.lm?.face) [dx, dz] = [-c.lm.face.dir[0], -c.lm.face.dir[1]];
    const sign = rand() < 0.5 ? -1 : 1;
    const passes = c.lm?.face?.passes ?? PASSES;
    const pass: Pass = c.lm ? passes[Math.floor(rand() * passes.length)]! : "watch";
    const shot = c.lm ? shoot(pass, c.lm, dx, dz, -dz * sign, dx * sign, rand) : watchShot(spec.watch!, c.at, rand);
    const eyes = shot.map((k) => k.eye);
    clear(spec, eyes, eyes);
    const p1 = shot[0]!.eye;
    const aim = shot[0]!.aim;
    const run = Math.hypot(p1[0] - prev.eye[0], p1[2] - prev.eye[2]);
    const span = entry ? ENTRY_S : Math.min(4.6, Math.max(2.6, run / 1.7));
    // Transits bow out to one side like a drone line rather than a ruler; long hops climb over the blocks between.
    if (entry || run > 1) {
      const k = entry ? 0.6 : 0.5;
      const bow = entry ? 0 : run * (0.1 + 0.15 * rand()) * (rand() < 0.5 ? -1 : 1);
      const mid: V3 = [
        prev.eye[0] + (p1[0] - prev.eye[0]) * k - dz * bow,
        entry ? Math.max(spec.cruise, prev.eye[1] * 0.25) : run > 2.5 ? Math.max(spec.cruise, prev.eye[1], p1[1]) : (prev.eye[1] + p1[1]) / 2,
        prev.eye[2] + (p1[2] - prev.eye[2]) * k + dx * bow,
      ];
      // A faced stop reached from behind: swing out in front of it, or the eye crosses the target and the heading whips.
      if (c.lm?.face && (mid[0] - c.at[0]) * -dx + (mid[2] - c.at[2]) * -dz < 0) {
        mid[0] = p1[0] - dx * run * 0.5;
        mid[2] = p1[2] - dz * run * 0.5;
      }
      clear(spec, [prev.eye, mid, p1], [mid]);
      f.keys.push({ t: prev.t + span * k, eye: mid, aim: [...aim], lm: c.key, pull: shot[0]!.pull === 0 ? 0.5 : 1 });
    }
    const t0 = prev.t + span;
    if (c.until !== undefined && !c.lm) {
      const k = Math.max(spec.watch!.hold[0], c.until - t0 + 0.05) / shot.at(-1)!.dt;
      for (const s of shot) s.dt *= k;
    }
    for (const { dt, aim: sa, ...s } of shot) f.keys.push({ ...s, t: t0 + dt, aim: [...sa], lm: c.key });
    f.route.push(c.key);
    f.stops.push({ key: c.key, pass, ...(c.from !== undefined ? { from: c.from } : {}), t0, t1: t0 + shot.at(-1)!.dt });
    if (f.stops.length > 48) f.stops.shift();
    f.recent = [c.key, ...f.recent].slice(0, COOL);
    f.lastAt = c.at;
  }
}

// ---- Fireworks: the watch stop is booked only around a show (fireworks.ts), never picked ----

/**
 * Cuts the route after the current leg and flies to a watch vantage, holding until flight time `until`.
 * The cut keeps the key after the next one, so the spline under the camera now is unchanged.
 */
export function bookWatch(f: Flight, now: number, until: number): boolean {
  const w = f.spec.watch;
  if (!w) return false;
  cutAfterLeg(f, now);
  // Owner's favourite view is from the fountain's rim (vantage 0).
  const from = w.vantages.length > 1 && f.rand() < 0.3 ? 1 : 0;
  f.queue = [{ key: w.key, at: w.vantages[from]!, from, until }, ...f.queue.filter((q) => q.key !== w.key)];
  extend(f);
  return true;
}

/** Cuts the camera to the watch vantage at flight time `now` (no fly-in) and holds it until `until`. */
export function cutToWatch(f: Flight, now: number, until: number): boolean {
  const w = f.spec.watch;
  if (!w) return false;
  const v = w.vantages[0]!;
  f.keys = [{ t: now, eye: [...v], aim: [...w.aim], pull: 0, still: true }];
  f.stops = [];
  f.route = [];
  f.lastAt = v;
  f.queue = [{ key: w.key, at: v, from: 0, until }, ...f.queue.filter((q) => q.key !== w.key)];
  extend(f);
  return true;
}

/** The Studio's fly control: `p` becomes the next stop, cut in the same way as a booked watch. */
export function flyNext(f: Flight, now: number, p: Planned) {
  if (flightStop(f, now)?.key === f.spec.watch?.key) cutHere(f, now);
  else cutAfterLeg(f, now);
  f.queue = [p, ...f.queue.filter((q) => q.key !== p.key)];
  extend(f);
}

/** Fireworks turned off: a booked watch still ahead is dropped and the route picks on. */
export function dropWatch(f: Flight, now: number) {
  const w = f.spec.watch;
  if (!w) return;
  cutAfterLeg(f, now);
  f.queue = f.queue.filter((q) => q.key !== w.key);
  extend(f);
}

/** Restarts the route from the camera's pose at `now`: a watch hold lasts a minute, so the next leg is too far off to wait for. */
function cutHere(f: Flight, now: number) {
  const eye: V3 = [0, 0, 0], aim: V3 = [0, 0, 0];
  const pull = flightPose(f, now, eye, aim);
  f.keys = [{ t: now, eye, aim, pull }];
  f.stops = [];
  f.route = [];
  f.lastAt = eye;
}

function cutAfterLeg(f: Flight, now: number) {
  const ks = f.keys;
  let i = 0;
  while (i + 1 < ks.length && ks[i + 1]!.t <= now) i++;
  // Just into a segment, its end tangent can still change unnoticed; later, keep one more key.
  const h = (ks[i + 1]?.t ?? now) - ks[i]!.t;
  const cut = Math.min(ks.length - 1, now - ks[i]!.t < 0.03 * h ? i + 1 : i + 2);
  const tc = ks[cut]!.t;
  ks.length = cut + 1;
  const gone = f.stops.filter((s) => s.t1 > tc).length;
  f.stops.length -= gone;
  f.route.length = Math.max(0, f.route.length - gone);
  f.lastAt = ks[cut]!.eye;
}

type Ch = (k: Key) => number;
const chans: Ch[] = [0, 1, 2].flatMap((c) => [(k: Key) => k.eye[c]!, (k: Key) => k.aim[c]!]).concat((k: Key) => k.pull ?? 1);

/** Nonuniform Catmull-Rom tangent (knots at the key times, so uneven spans don't jerk); hold keys take the drift between hold keys. */
function tangent(ks: Key[], j: number, ch: Ch) {
  const k = ks[j]!;
  let a = ks[j - 1], b = ks[j + 1];
  if (k.still) {
    if (!a?.still) a = undefined;
    if (!b?.still) b = undefined;
  }
  if (!a && !b) return 0;
  if (!a) return (ch(b!) - ch(k)) / (b!.t - k.t);
  if (!b) return (ch(k) - ch(a)) / (k.t - a.t);
  const d0 = (ch(k) - ch(a)) / (k.t - a.t);
  const d1 = (ch(b) - ch(k)) / (b.t - k.t);
  return (d0 * (b.t - k.t) + d1 * (k.t - a.t)) / (b.t - a.t);
}

/** Eye and aim at flight time `t` (seconds since the start), extending the route as it runs out; returns the pull-back share (0 while watching). */
export function flightPose(f: Flight, t: number, eye: V3, aim: V3): number {
  while (f.keys[f.keys.length - 2]!.t <= t) extend(f);
  const ks = f.keys;
  let i = 0;
  while (ks[i + 1]!.t <= t) i++;
  // Old keys are dead weight once two behind; keep one before the segment for the spline.
  if (i > 3) {
    ks.splice(0, i - 1);
    i = 1;
  }
  return poseOn(f, i, t, eye, aim);
}

/** flightPose for a time at or after the live one, without dropping keys the live camera still needs. */
export function flightPoseAhead(f: Flight, t: number, eye: V3, aim: V3): number {
  while (f.keys[f.keys.length - 2]!.t <= t) extend(f);
  let i = 0;
  while (f.keys[i + 1]!.t <= t) i++;
  return poseOn(f, i, t, eye, aim);
}

function poseOn(f: Flight, i: number, t: number, eye: V3, aim: V3): number {
  const ks = f.keys;
  const k1 = ks[i]!;
  const k2 = ks[i + 1]!;
  const h = k2.t - k1.t;
  const u = Math.max(0, Math.min(1, (t - k1.t) / h));
  const u2 = u * u, u3 = u2 * u;
  const [h00, h10, h01, h11] = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
  const out = chans.map((ch) => h00 * ch(k1) + h10 * h * tangent(ks, i, ch) + h01 * ch(k2) + h11 * h * tangent(ks, i + 1, ch));
  for (let c = 0; c < 3; c++) {
    eye[c] = out[c * 2]!;
    aim[c] = out[c * 2 + 1]!;
  }
  eye[1] = Math.max(eye[1], f.spec.floor);
  return Math.max(0, Math.min(1, out[6]!));
}

/** The stop being approached or shot at time `t`. */
export function flightStop(f: Flight, t: number): Stop | undefined {
  return f.stops.find((s) => s.t1 > t);
}

/** Landmark the camera is heading to or passing at time `t` (switching as a pass ends), then the one after. */
export function flightAhead(f: Flight, t: number): string[] {
  const out: string[] = [];
  for (const k of f.keys) if (k.t > t && k.lm && out.at(-1) !== k.lm && out.push(k.lm) >= 2) break;
  return out;
}

/** Column-major view matrix looking from `eye` at `aim`. */
export function lookAt(o: Float32Array, eye: V3, aim: V3, up: V3) {
  let zx = eye[0] - aim[0], zy = eye[1] - aim[1], zz = eye[2] - aim[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
}
