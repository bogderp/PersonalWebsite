// Formation ids with the camera presets and maximum focus each offers; the story schema validates against it.
export const FORMATIONS = {
  placeholder: {},
  name: {},
  roots: {},
  helix: {},
  "helix-unwind": {},
  network: {},
  "network-web": {},
  mosaic: {},
  "mosaic-streams": {},
  agents: { cameras: ["ask"] },
  "agent-paths": { focus: 8 },
  pillars: { focus: 3 },
  factory: { focus: 2 },
  "career-pair": { focus: 2 },
  projects: { focus: 5 },
  games: {},
  snowboard: {},
  music: {},
  chicago: { cameras: ["overview", "fly", "fountain", "skyline", "park"] },
  fork: {},
  "dot-budget": {},
  "dot-budget-full": {},
  city: {},
  sky: {},
  ship: {},
  fleet: {},
  thinking: {},
} as const satisfies Record<string, { cameras?: readonly string[]; focus?: number }>;

export type FormationId = keyof typeof FORMATIONS;
export const FORMATION_IDS = /* @__PURE__ */ Object.keys(FORMATIONS) as FormationId[];
