// Runtime entry for the particle library. Other entries: loaders (eager), static (build-time), dev, testhooks.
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
  View,
} from "./types";
export { warmGl } from "./warm-gl";
export { MODE, Writer } from "./writer";

export { loadArcade, loadDirector, loadHint } from "./loaders";
