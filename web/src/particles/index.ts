// Public entry for the particle library; consumers import from here, not from internal files.
export { Engine, substeps, type FrameInput, type Side } from "./engine";
export { placeholder } from "./formations/placeholder";
export { GROUND, GROUND_HEX } from "./ground";
export { isSoftwareRenderer, probeRenderer, rendererString } from "./gl";
export { LEVELS, nextLevel, startQuality } from "./quality";
export { gauss, mulberry, type Rand } from "./rand";
export type {
  BuildCtx,
  Camera,
  DispersionId,
  Formation,
  FormationDef,
  PaletteId,
  Theme,
  View,
} from "./types";
export { warmGl } from "./warm-gl";
export { MODE, Writer } from "./writer";
