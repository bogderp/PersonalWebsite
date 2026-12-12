import { INTROS } from "./intro";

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

const deg = (r: number) => ((r * 180) / Math.PI).toFixed(1);

/** `?debug` on the page: a small corner panel of live engine state. Null when the flag is absent. */
export function createDebug(force = false): ((s: DebugState) => void) | null {
  if (!force && !new URLSearchParams(location.search).has("debug")) return null;
  const el = document.createElement("pre");
  el.className = "debug-panel";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText =
    "position:fixed;right:8px;bottom:8px;z-index:9999;margin:0;padding:8px 10px;font:11px/1.45 ui-monospace,monospace;" +
    "color:#e8e8e8;background:rgba(0,0,0,.72);border-radius:6px;pointer-events:none;white-space:pre";
  document.body.append(el);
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
    if (now - shownAt < 200) return;
    shownAt = now;
    const peak = rates.reduce((m, x) => Math.max(m, x.r), 0);
    el.textContent = [
      `fps     ${fps.toFixed(0)}  level ${s.level}`,
      `beat    ${s.beat}  (${s.pos.toFixed(2)})  art ${s.art}`,
      // The preset camera sits idle under the fly-by, so its numbers would read as stuck.
      s.flyW > 0.5 ? "camera  fly-by (eye line below)" : `camera  yaw ${deg(s.cam.yaw)}°  pitch ${deg(s.cam.pitch)}°  zoom ${s.cam.zoom.toFixed(2)}`,
      `dots    ${s.dots}²${s.detail ? `  detail ${s.detail}` : ""}`,
      `intro   ${s.intro}  (?intro= ${INTROS.join("|")})`,
      `fly     ${s.flyW.toFixed(2)}${s.route ? `  ${s.route}` : ""}`,
      s.shot ? `shot    ${s.shot}` : "",
      s.eye && s.flyW > 0.5 ? `eye     h ${s.eye[0].toFixed(0)} m  dist ${s.eye[1].toFixed(0)} m  aim h ${s.eye[2].toFixed(0)} m` : "",
      s.pilot,
      s.flyW > 0.5 ? `turn    ${deg(rate)}°/s  peak(3s) ${deg(peak)}°/s` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };
}
