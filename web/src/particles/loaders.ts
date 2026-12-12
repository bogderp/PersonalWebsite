// Tiny so eager scripts reach the lazy chunks without pulling in the barrel (Engine, shaders).
export const loadDirector = () => import("./director");
export const loadHint = () => import("./arcade/hint");
export const loadArcade = () => import("./arcade/game");
