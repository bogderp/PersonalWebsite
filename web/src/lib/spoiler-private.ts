// Censored text stays out of the public repo: build-log.yaml carries ids, spoilers.private.yaml carries words.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";

export const PRIVATE_FILE = "spoilers.private.yaml";
// Shown on confirm when the private file is absent; says nothing about what is hidden.
export const NOT_AVAILABLE = "Not available in this build.";

export type Private = { spans: Record<string, string>; eggs: Record<string, { feat?: string; body?: string }> };

const REF = /!!sp:([\w-]+)\s*sp!!/g;
const SPAN = /!!sp(?!:)\s([\s\S]*?)\ssp!!/g;

/** SPOILERS_FILE overrides the set's own file so tests can point at a fixture or at nothing. */
export function readPrivate(setDir: string, env: NodeJS.ProcessEnv = process.env): Private {
  const file = env.SPOILERS_FILE ?? join(setDir, PRIVATE_FILE);
  const doc = (existsSync(file) ? parse(readFileSync(file, "utf8")) : null) as Partial<Private> | null;
  return { spans: doc?.spans ?? {}, eggs: doc?.eggs ?? {} };
}

const walk = (v: unknown, f: (s: string) => string): unknown =>
  typeof v === "string"
    ? f(v)
    : Array.isArray(v)
      ? v.map((x) => walk(x, f))
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, f)]))
        : v;

type Egg = { id: string; feat?: string; body?: string };

/** Fills ids from `priv`; an id it lacks becomes a span or passage reading NOT_AVAILABLE. */
export function resolveSpoilers<T>(doc: T, priv: Private): T {
  const out = walk(doc, (s) => s.replace(REF, (_, id: string) => `!!sp ${priv.spans[id] ?? NOT_AVAILABLE} sp!!`)) as { eggs?: Egg[] };
  if (Array.isArray(out.eggs)) {
    out.eggs = out.eggs.map((e) => ({ ...e, ...priv.eggs[e.id], body: priv.eggs[e.id]?.body ?? e.body ?? NOT_AVAILABLE }));
  }
  return out as T;
}

/** Splits a full build log into a public text (ids only) and the private words. */
export function splitSpoilers(src: string): { publicYaml: string; priv: Private } {
  const priv: Private = { spans: {}, eggs: {} };
  let n = 0;
  let publicYaml = src.replace(SPAN, (_, words: string) => {
    const id = `p${++n}`;
    priv.spans[id] = words.replace(/\s*\n\s*/g, " ").trim();
    return `!!sp:${id} sp!!`;
  });
  const eggs = (parse(publicYaml) as { eggs?: Egg[] }).eggs ?? [];
  for (const e of eggs) priv.eggs[e.id] = { ...(e.feat ? { feat: e.feat } : {}), body: e.body ?? "" };
  if (eggs.length) {
    publicYaml = publicYaml.replace(/^eggs:\n(?:(?:[ \t].*)?\n)*/m, `eggs:\n${eggs.map((e) => `  - id: ${e.id}\n`).join("")}`);
  }
  return { publicYaml, priv };
}

export const stringifyPrivate = (p: Private) => stringify(p, { lineWidth: 0 });
