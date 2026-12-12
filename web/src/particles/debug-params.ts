// Which story URL flags stack. Everything not named in RULES stacks freely (intro, morph, dots, skyline).

interface Rule {
  /** True when this flag's new value (null = removed) triggers the rule. */
  when: (value: string | null) => boolean;
  on: string;
  drop?: string[];
  add?: string[];
  why: string;
}

const RULES: Rule[] = [
  // The hand-flown camera replaces the route's, so a landmark opener has nothing to steer.
  { on: "fly", when: (v) => !!v, drop: ["pilot", "cam"], why: "Pilot flies the camera itself, so it ignores the route opener" },
  { on: "pilot", when: (v) => v !== null, drop: ["fly"], why: "Pilot flies the camera itself, so it ignores the route opener" },
  { on: "pilot", when: (v) => v === null, drop: ["cam"], why: "Pilot start only applies to Pilot" },
  { on: "cam", when: (v) => !!v, add: ["pilot"], drop: ["fly"], why: "Pilot start only applies to Pilot" },
  // pilot.ts forces the debug panel on, so turning debug off alone would do nothing.
  { on: "debug", when: (v) => v === null, drop: ["pilot", "cam"], why: "Pilot keeps the debug panel on" },
];

export interface Stacked {
  next: URLSearchParams;
  /** Other flags the change turned on or off, with the reason. */
  side: { key: string; on: boolean; why: string }[];
}

/** Sets key to value (null removes it) and resolves the flags it clashes with. */
export function stack(q: URLSearchParams, key: string, value: string | null): Stacked {
  const next = new URLSearchParams(q);
  if (value === null) next.delete(key);
  else next.set(key, value);
  const side: Stacked["side"] = [];
  for (const r of RULES) {
    if (r.on !== key || !r.when(value)) continue;
    for (const k of r.drop ?? []) if (next.has(k)) [next.delete(k), side.push({ key: k, on: false, why: r.why })];
    for (const k of r.add ?? []) if (!next.has(k)) [next.set(k, ""), side.push({ key: k, on: true, why: r.why })];
  }
  return { next, side };
}

/** Clashes already in a URL (typed by hand): each flag that is set but has no effect, with the reason. */
export function clashes(q: URLSearchParams): { key: string; why: string }[] {
  const out: { key: string; why: string }[] = [];
  if (q.get("fly") && q.has("pilot")) out.push({ key: "fly", why: "Pilot flies the camera itself, so it ignores the route opener" });
  if (q.get("cam") && !q.has("pilot")) out.push({ key: "cam", why: "Pilot start only applies to Pilot" });
  return out;
}

/** The query string with bare flags as ?debug rather than ?debug=. */
export const queryOf = (q: URLSearchParams) => q.toString().replace(/=(?=&|$)/g, "");
