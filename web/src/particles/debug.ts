
export interface DebugState {
  dt: number;
  beat: string;
  pos: number;
  art: string;
  level: number;
  cam: { yaw: number; pitch: number; zoom: number };
  flyW: number;
  route: string;
  dots: number;
  shot: string;
  detail: string;
  /** Fly-by eye height, eye-to-aim distance, aim height (metres), when the formation knows its scale. */
  eye: [number, number, number] | null;
  pilot: string;
  intro: string;
  /** Fly-by view direction, for its turn rate. */
  look: ArrayLike<number> | null;
}

/** One readout line; `wide` spans the panel for long values. */
export interface ReadRow {
  k: string;
  v: string;
  wide?: boolean;
}

const deg = (r: number) => ((r * 180) / Math.PI).toFixed(1);

let last: readonly ReadRow[] = [];
const sinks = new Set<(rows: readonly ReadRow[]) => void>();

/** The Studio's Readout section and pill listen here; the readout has no element of its own. */
export function watchReadout(fn: (rows: readonly ReadRow[]) => void): () => void {
  sinks.add(fn);
  fn(last);
  return () => sinks.delete(fn);
}

/** `?debug`: samples live engine state for the Studio. Null when the flag is absent. */
export function createDebug(force = false): ((s: DebugState) => void) | null {
  if (!force && !new URLSearchParams(location.search).has("debug")) return null;
  let fps = 60;
  let shownAt = 0;
  let prev: [number, number, number] | null = null;
  const rates: { t: number; r: number }[] = [];
  return (s) => {
    const now = performance.now();
    if (s.dt > 0) fps += (1 / s.dt - fps) * 0.05;
    let rate = 0;
    if (s.look && s.flyW > 0.5) {
      const n = Math.hypot(s.look[0]!, s.look[1]!, s.look[2]!) || 1;
      const v: [number, number, number] = [s.look[0]! / n, s.look[1]! / n, s.look[2]! / n];
      if (prev && s.dt > 0) rate = Math.acos(Math.min(1, v[0] * prev[0] + v[1] * prev[1] + v[2] * prev[2])) / s.dt;
      prev = v;
      rates.push({ t: now, r: rate });
    } else prev = null;
    while (rates.length && now - rates[0]!.t > 3000) rates.shift();
    if (now - shownAt < 200 || !sinks.size) return;
    shownAt = now;
    const peak = rates.reduce((m, x) => Math.max(m, x.r), 0);
    const flying = s.flyW > 0.5;
    const rows: (ReadRow | false)[] = [
      { k: "fps", v: fps.toFixed(0) },
      { k: "level", v: String(s.level) },
      { k: "beat", v: s.beat },
      { k: "pos", v: s.pos.toFixed(2) },
      { k: "art", v: s.art },
      { k: "dots", v: `${s.dots}²` },
      { k: "intro", v: s.intro },
      { k: "fly", v: s.flyW.toFixed(2) },
      // The preset camera sits idle under the fly-by, so its numbers would read as stuck.
      !flying && { k: "yaw", v: `${deg(s.cam.yaw)}°` },
      !flying && { k: "pitch", v: `${deg(s.cam.pitch)}°` },
      !flying && { k: "zoom", v: s.cam.zoom.toFixed(2) },
      flying && { k: "turn", v: `${deg(rate)}°/s` },
      flying && { k: "peak 3s", v: `${deg(peak)}°/s` },
      !!(s.eye && flying) && { k: "eye h", v: `${s.eye![0].toFixed(0)} m` },
      !!(s.eye && flying) && { k: "aim h", v: `${s.eye![2].toFixed(0)} m` },
      !!(s.eye && flying) && { k: "dist", v: `${s.eye![1].toFixed(0)} m` },
      !!s.shot && { k: "shot", v: s.shot, wide: true },
      !!s.route && { k: "route", v: s.route.split(",").join(", "), wide: true },
      !!s.detail && { k: "detail", v: s.detail, wide: true },
      !!s.pilot && { k: "pilot", v: s.pilot.replace(/^pilot\s+/, ""), wide: true },
    ];
    last = rows.filter((r): r is ReadRow => !!r);
    for (const f of sinks) f(last);
  };
}
