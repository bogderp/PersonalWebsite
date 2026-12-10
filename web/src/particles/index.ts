// Public entry for the particle library; consumers import from here, not from internal files.
export type { Engine, FrameInput, Side } from "./engine";
export { placeholder } from "./formations/placeholder";
export { GROUND, GROUND_HEX } from "./ground";
export { isSoftwareRenderer, probeRenderer, rendererString } from "./gl";
export { FORMATION_IDS, FORMATIONS, type FormationId } from "./ids";
export { pairsFor, type ActColors } from "./palette";
export { LEVELS, nextLevel, startQuality } from "./quality";
export { gauss, mulberry, type Rand } from "./rand";
export { createRegistry, LOADERS, loadFormation, type Loaded } from "./registry";
export { beatProgress, easeInOutExpo, jumpDuration, nearestBeat } from "./scroll";
export type {
  BuildCtx,
  Camera,
  DispersionId,
  Formation,
  FormationDef,
  PaletteId,
  StoryApi,
  StoryOptions,
  Theme,
  View,
} from "./types";
export { warmGl } from "./warm-gl";
export { MODE, Writer } from "./writer";

// Engine and director are lazy chunks. A static value export of engine.ts would stay in the
// entry (its shader templates defeat tree-shaking) and blow the 5 KB initial budget.
export const loadDirector = () => import("./director");
export const loadEngine = () => import("./engine");
