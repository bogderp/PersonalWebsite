export const DEG = Math.PI / 180;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smooth = (u: number): number => u * u * (3 - 2 * u);
/** Frame-rate independent blend factor for rate k per second. */
export const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
/** `cur` moved toward `to` by `damp(k, dt)`. */
export const approach = (cur: number, to: number, k: number, dt: number): number => cur + (to - cur) * damp(k, dt);
/** Degrees folded into [-180, 180). */
export const wrapDeg = (d: number): number => ((((d % 360) + 540) % 360) - 180);
