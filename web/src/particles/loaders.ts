// Eager entry for page scripts: tiny, reaches the lazy chunks without pulling in the barrel (Engine, shaders).
// Also carries the other eager-safe pieces (warmGl, story types).
export { warmGl } from "./warm-gl";
export { probeRenderer } from "./gl";
export type { StoryApi, StoryOptions } from "./types";

export const loadDirector = () => import("./director");
export const loadHint = () => import("./arcade/hint");
export const loadArcade = () => import("./arcade/game");

/** Name chunk now; skyline 400 ms after `after` settles, so it doesn't starve the director's workers (measured). */
export function prefetchNameBeat(after: Promise<unknown>): void {
  void import("./formations/name").catch(() => {});
  void after.then(() => new Promise((r) => setTimeout(r, 400))).then(() => import("./formations/skyline-src")).then((m) => fetch(m.skylineUrl)).catch(() => {});
}
export const loadEngine = () => import("./engine");
export const loadThinking = () => import("./formations/thinking");
