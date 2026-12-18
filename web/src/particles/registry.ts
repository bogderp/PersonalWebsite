import { placeholder } from "./formations/placeholder";
import type { FormationId } from "./ids";
import type { FormationDef } from "./types";

type Module = { formations: Partial<Record<FormationId, FormationDef>> };
export type Loaders = Record<FormationId, () => Promise<Module>>;
export interface Loaded {
  def: FormationDef;
  /** True when the placeholder stands in for a stubbed or failed module. */
  fallback: boolean;
}

const name = () => import("./formations/name");
const roots = () => import("./formations/roots");
const helix = () => import("./formations/helix");
const network = () => import("./formations/network");
const mosaic = () => import("./formations/mosaic");
const agents = () => import("./formations/agents");
const pillars = () => import("./formations/pillars");
const factory = () => import("./formations/factory");
const careerPair = () => import("./formations/career-pair");
const projects = () => import("./formations/projects");
const games = () => import("./formations/games");
const snowboard = () => import("./formations/snowboard");
const music = () => import("./formations/music");
const chicago = () => import("./formations/chicago");
const fork = () => import("./formations/fork");
const dotBudget = () => import("./formations/dot-budget");
const city = () => import("./formations/city");
const sky = () => import("./formations/sky");
const ship = () => import("./formations/ship");
const fleet = () => import("./formations/fleet");
const thinking = () => import("./formations/thinking");

// Paired ids share a module (and its seed), so a morph between them moves the same particles.
export const LOADERS: Loaders = {
  placeholder: async () => ({ formations: { placeholder } }),
  name,
  roots,
  helix,
  "helix-unwind": helix,
  network,
  "network-web": network,
  mosaic,
  "mosaic-streams": mosaic,
  agents,
  "agent-paths": agents,
  pillars,
  factory,
  "career-pair": careerPair,
  projects,
  games,
  snowboard,
  music,
  chicago,
  fork,
  "dot-budget": dotBudget,
  "dot-budget-full": dotBudget,
  city,
  sky,
  ship,
  fleet,
  thinking,
};

/** A failed import is dropped so the next call retries it. */
export function createRegistry(loaders: Loaders): (id: FormationId) => Promise<Loaded> {
  const modules = new Map<FormationId, Promise<Module>>();
  return async (id) => {
    try {
      let p = modules.get(id);
      if (!p) {
        p = loaders[id]();
        modules.set(id, p);
        p.catch(() => modules.delete(id));
      }
      const def = (await p).formations[id];
      return def ? { def, fallback: false } : { def: placeholder, fallback: true };
    } catch {
      return { def: placeholder, fallback: true };
    }
  };
}

export const loadFormation = /* @__PURE__ */ createRegistry(LOADERS);

/** Caches only real defs, so a transient import failure is retried instead of pinned. */
export function rememberDef(defs: Map<FormationId, Loaded>, id: FormationId, l: Loaded): void {
  if (!l.fallback) defs.set(id, l);
}
