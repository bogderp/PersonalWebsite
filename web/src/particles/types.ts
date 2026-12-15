import type { FlightSpec } from "./flight";
import type { HeliHit } from "./pilot-touch";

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
  /** Opening screen pool shares (Studio knobs); omitted keys use the defaults. */
  split?: { sky?: number | undefined; name?: number | undefined };
  /** Every fly-by landmark in full detail at once (512² budget). */
  full?: boolean;
  /** Two-up layout: several of this formation's models drawn side by side in one grid. */
  group?: "duo" | "trio";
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
  /** Where the active beat's formation sits on screen right now; null until it is built. */
  screen(): ScreenMap | null;
  /** The fly-by's tappable helicopter in viewport px, or null when it is not on screen. */
  heli(): HeliHit | null;
  /** Dims every particle toward the ground (0..1), eased, e.g. while the arcade draws its own. */
  hold(v: number): void;
  /** Time scale for the whole scene, 1 = normal. */
  slow(f: number): void;
  /** A beat's current yaw in rad (idle spin or swing plus the user's drag); `cell` adds that two-up model's own drag. */
  turnOf(index: number, cell?: number): number;
}

export interface ScreenMap {
  id: string;
  /** Formation-space point to viewport CSS px, with the live rotation, scale and perspective. */
  project(x: number, y: number, z: number, out: Float32Array): void;
  pos: Float32Array;
  aux: Float32Array;
  c0: Float32Array;
  c1: Float32Array;
  ground: [number, number, number];
}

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
  /** Three flag tones (rgb, 9 floats) for TRAVEL points. */
  alt?(): Float32Array;
  /** Landmarks a `fly` camera tours. */
  flight?: FlightSpec;
  /** Beat level 0..1 at time `t` seconds, fed to `uPulse` for PULSE bars. */
  pulse?(t: number): number;
}
