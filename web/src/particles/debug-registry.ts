// Every URL param the site reads, and how the `?debug` Studio offers it. Rules for adding one: STUDIO.md.
// debug-registry.test.ts scans src for unregistered params and fails on an entry that is neither live nor bootOnly.
import { INTROS } from "./intro";
import { FORCE_VALUES } from "./fireworks";
import { LEVELS } from "./quality";
import { DUST_RANGE, NAME_RANGE, SKY_RANGE } from "./formations/open-split";
import type { LiveKey } from "./studio";

export const SECTIONS = ["Fireworks", "Tour & camera", "Story & transitions", "Layout", "Quality", "Debug", "Dev page (/dev)"] as const;
export type Section = (typeof SECTIONS)[number];

interface Base {
  name: string;
  /** Choices; "flag" = present or not; "text" = free value; "landmarks" = filled at run time by the live control; "range" = a slider (`range`). */
  values: readonly string[] | "flag" | "text" | "landmarks" | "range";
  /** Option text per value, when the raw value says little. */
  labels?: readonly string[];
  description: string;
  section: Section;
  /** Dev-page params are listed but not clickable: they only mean something on /dev. */
  page?: "dev";
}

/** Applied at once through the Studio control of the same name (studio.ts); `again` labels its repeat button. */
export interface LiveParam extends Base {
  name: LiveKey;
  live: true;
  again?: string;
  range?: { min: number; max: number; step: number; def: number };
  bootOnly?: never;
}

/** Read once at load; the reason says why a live control can't do it. */
export interface BootParam extends Base {
  bootOnly: string;
  live?: never;
}

export type ParamDef = LiveParam | BootParam;

const DEV = "Read once by the /dev page as it loads; the Studio does not mount there";

export const PARAMS: readonly ParamDef[] = [
  { name: "fireworks", values: [...FORCE_VALUES, "off"], description: "Navy Pier show: now, its finale, one shell kind on repeat, or off; default every 8 min on the wall clock", section: "Fireworks", live: true, again: "Fire" },
  { name: "fly", values: "landmarks", description: "Fly the tour to this landmark next (from load: open the route there)", section: "Tour & camera", live: true, again: "Go" },
  { name: "pilot", values: "flag", description: "Hand-fly the fly-by camera from where the tour is; off hands it back", section: "Tour & camera", live: true },
  { name: "cam", values: "text", description: "Pilot start pose from load: e,n,h,heading,pitch", section: "Tour & camera", bootOnly: "A start pose for ?pilot at load; live, the Pilot control takes over from the tour's pose and C copies a ?cam link" },
  { name: "morph", values: ["print", "siphon", "scan", "traces", "lattice", "reels"], description: "Pin one scroll transition; default rotates", section: "Story & transitions", live: true },
  { name: "intro", values: INTROS, description: "Landing animation, replayed in place; default random (Santa in December)", section: "Story & transitions", live: true, again: "Replay" },
  { name: "jump", values: ["fast", "calm", "cut"], description: "Timeline jump: fast morph with the copy overlapping (default), the old calm 2.6 s morph then copy, or a cut with no morph", section: "Story & transitions", live: true },
  { name: "skyshare", values: "range", range: SKY_RANGE, description: "Share of the opening screen's dots in the skyline; default 0.30", section: "Layout", live: true },
  { name: "nameshare", values: "range", range: NAME_RANGE, description: "Share of the opening screen's dots in the name; default 0.60", section: "Layout", live: true },
  { name: "dustshare", values: "range", range: DUST_RANGE, description: "Share of the opening screen's dots left as dust; default 0.10. The three always sum to 1", section: "Layout", live: true },
  { name: "bikes", values: ["off", "light", "busy"], description: "Lakefront Trail cyclists in the fly-by: how many of the built riders show; default in between", section: "Tour & camera", live: true },
  { name: "trio", values: ["stage", "stairs", "spot", "row"], description: "Spike: arrangement of the three-model slots (default stairs)", section: "Layout", live: true },
  { name: "layout", values: ["one"], description: "One beat per screen instead of the two-up desktop layout", section: "Layout", bootOnly: "Regroups the beat articles before the director reads them; every per-beat cache is sized from that list" },
  { name: "level", values: LEVELS.map((_, i) => String(i)), labels: LEVELS.map((l, i) => `${i}: dpr ${l.dpr}, ${Math.round(l.frac * 100)}% dots`), description: "Hold the quality ladder at one step (resolution and share of dots drawn); default adapts to frame time", section: "Quality", live: true },
  { name: "dots", values: ["1024", "512", "320", "192"], description: "Pin the particle count (side²); default follows measured speed", section: "Quality", bootOnly: "Sizes the GPU buffers and every formation build; the ladder only grows or shrinks it on the next load too" },
  { name: "skyline", values: ["packed"], description: "Use the smaller packed skyline file", section: "Quality", bootOnly: "Chooses which skyline file the city chunk fetches, once, when it first loads" },
  { name: "thinking", values: ["replay"], description: "Chat on /agents answers from a scripted stream, to watch the thinking state", section: "Debug", bootOnly: "Swaps the chat client before the island mounts" },
  { name: "debug", values: "flag", description: "This Studio and the live engine readout", section: "Debug", bootOnly: "Mounts the Studio itself, so nothing is there to switch it live" },
  { name: "f", values: "text", description: "Formation id to show", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "camera", values: "text", description: "Named camera of the formation", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "dispersion", values: ["flow", "ripple", "scatter", "orbit"], description: "Dispersion style", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "focus", values: "text", description: "Focus index passed to the formation", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "size", values: ["192", "320"], description: "Particle side; default from quality", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "still", values: ["1"], description: "Freeze after the first settled frame", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "clock", values: ["fixed"], description: "Fixed clock for repeatable shots", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "full", values: ["1"], description: "Full resolution, no quality scaling", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
  { name: "hover", values: "text", description: "Hover point x,y in world units", section: "Dev page (/dev)", page: "dev", bootOnly: DEV },
];
