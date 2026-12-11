// Public entry for the particle library; consumers import from here, not from internal files.
export { Engine, substeps, type FrameInput, type Side } from "./engine";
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
  ScreenMap,
  StoryApi,
  StoryOptions,
  Theme,
  View,
} from "./types";
export { warmGl } from "./warm-gl";
export { MODE, Writer } from "./writer";

// The director (and with it the engine) is a lazy chunk; package.json `sideEffects` lets the
// entry drop the unused engine re-export.
export const loadDirector = () => import("./director");

// Easter-egg chunks: fetched only after the first correct step (hint) or the full code (arcade).
export const loadHint = () => import("./arcade/hint");
export const loadArcade = () => import("./arcade/game");
