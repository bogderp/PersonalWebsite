import { INTROS } from "./intro";
import { FORCE_VALUES } from "./fireworks";

export type ParamGroup = "Particles & quality" | "Layout & spikes" | "Camera & pilot" | "Debug" | "Dev page (/dev)";

export interface ParamDef {
  name: string;
  /** Choices; "flag" = present or not; "text" = free value; "landmarks" = filled from the fly-by route. */
  values: readonly string[] | "flag" | "text" | "landmarks";
  description: string;
  group: ParamGroup;
  /** Dev-page params are listed but not clickable: they only mean something on /dev. */
  page?: "dev";
}

// Every URL param read in src/ must be here; debug-registry.test.ts scans the source for misses.
export const PARAMS: readonly ParamDef[] = [
  { name: "dots", values: ["1024", "512", "320", "192"], description: "Pin the particle count (side²); default follows measured speed", group: "Particles & quality" },
  { name: "intro", values: INTROS, description: "Landing animation; default random (Santa in December)", group: "Particles & quality" },
  { name: "morph", values: ["print", "siphon", "scan", "traces", "lattice", "reels"], description: "Pin one scroll transition; default rotates", group: "Particles & quality" },
  { name: "skyline", values: ["packed"], description: "Use the smaller packed skyline file", group: "Particles & quality" },
  { name: "layout", values: ["one"], description: "One beat per screen instead of the two-up desktop layout", group: "Layout & spikes" },
  { name: "banner", values: ["a", "b", "c"], description: "Spike: fly-by roof banner look: a survey tag (default), b pill, c map callout", group: "Layout & spikes" },
  { name: "trio", values: ["stage", "stairs", "spot", "row"], description: "Spike: arrangement of the three-model slots (default stairs)", group: "Layout & spikes" },
  { name: "fly", values: "landmarks", description: "Open the Chicago fly-by at this landmark", group: "Camera & pilot" },
  { name: "pilot", values: "flag", description: "Hand-fly the fly-by camera from load", group: "Camera & pilot" },
  { name: "cam", values: "text", description: "Pilot start pose: e,n,h,heading,pitch", group: "Camera & pilot" },
  { name: "fireworks", values: FORCE_VALUES, description: "Navy Pier show from when the tour starts: now, its finale, or one shell kind on repeat; default every 8 min", group: "Camera & pilot" },
  { name: "debug", values: "flag", description: "Live engine panel and this menu", group: "Debug" },
  { name: "f", values: "text", description: "Formation id to show", group: "Dev page (/dev)", page: "dev" },
  { name: "camera", values: "text", description: "Named camera of the formation", group: "Dev page (/dev)", page: "dev" },
  { name: "theme", values: "text", description: "Force a theme (otherwise picked at random)", group: "Dev page (/dev)", page: "dev" },
  { name: "dispersion", values: ["flow", "ripple", "scatter", "orbit"], description: "Dispersion style", group: "Dev page (/dev)", page: "dev" },
  { name: "focus", values: "text", description: "Focus index passed to the formation", group: "Dev page (/dev)", page: "dev" },
  { name: "size", values: ["192", "320"], description: "Particle side; default from quality", group: "Dev page (/dev)", page: "dev" },
  { name: "still", values: ["1"], description: "Freeze after the first settled frame", group: "Dev page (/dev)", page: "dev" },
  { name: "clock", values: ["fixed"], description: "Fixed clock for repeatable shots", group: "Dev page (/dev)", page: "dev" },
  { name: "full", values: ["1"], description: "Full resolution, no quality scaling", group: "Dev page (/dev)", page: "dev" },
  { name: "hover", values: "text", description: "Hover point x,y in world units", group: "Dev page (/dev)", page: "dev" },
];

export const GROUPS: readonly ParamGroup[] = ["Particles & quality", "Layout & spikes", "Camera & pilot", "Debug", "Dev page (/dev)"];
