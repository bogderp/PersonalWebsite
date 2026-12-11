import type { FlightSpec } from "./flight";

// pos = (x, y, z, 15 * brightness + hue) and aux = (x, y, z, mode + u); see shaders.ts `shape()`.
export interface Formation {
  pos: Float32Array;
  aux: Float32Array;
}

export interface View {
  w: number;
  h: number;
  spin: number;
  tilt: number;
  pitch: number;
  drag: boolean;
  swing: number;
  /** Phone tilt (touch devices) adds yaw and pitch while this beat is active. */
  phoneTilt?: boolean;
}

export interface Camera {
  yaw: number;
  pitch: number;
  zoom: number;
  pan: [number, number, number];
  /** Formation-space point the camera centres and zooms on. Default: the formation origin. */
  pivot?: [number, number, number];
  /** 0..1 fraction of brightness removed, e.g. to quiet particles behind a button. Default 0. */
  dim?: number;
  /** Fly the formation's `flight` route instead of holding this framing (which stays the reduced-motion poster). */
  fly?: boolean;
}

export interface BuildCtx {
  /** Test override only: a formation module owns its seed so paired ids share particles. */
  seed?: number;
  data?: ArrayBuffer;
  font?: string;
  focus?: number;
  /** Fly-by detail variant: 1-based landmark indices whose monuments get extra points. */
  detail?: number[];
  /** Every fly-by landmark in full detail at once (512² budget). */
  full?: boolean;
}

export interface StoryOptions {
  /** Aborting tears the story down and leaves the posters showing. */
  signal: AbortSignal;
  /** Resolves when the site API answers; the library has no API client of its own. */
  status?: () => Promise<unknown>;
}

/** Handle the director exposes as `window.__particles` and in the `particles:ready` event detail. */
export interface StoryApi {
  setPalette(id: PaletteId): void;
  setDispersion(id: DispersionId): void;
  destroy(): void;
}

export type Theme = "dark" | "light";
export type DispersionId = "flow" | "ripple" | "scatter" | "orbit";
export type PaletteId = "story" | "night";

export interface FormationDef {
  build(n: number, ctx: BuildCtx): Formation;
  view: View;
  /** Overrides of `view` when the viewport is taller than wide. */
  portrait?: Partial<View>;
  cameras?: Record<string, Camera>;
  /** `.bin` URL fetched on the main thread and handed to `build` as `ctx.data`. */
  data?: string;
  thread?: "worker" | "main";
  /** Three flag tones (rgb, 9 floats) for TRAVEL points, toned for the theme. */
  alt?(theme: Theme): Float32Array;
  /** Landmarks a `fly` camera tours. */
  flight?: FlightSpec;
  /** Beat level 0..1 at time `t` seconds, fed to `uPulse` for PULSE bars. */
  pulse?(t: number): number;
}
