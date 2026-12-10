import { readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";
import { gzipSync } from "node:zlib";

// Phase 3's lazy egg and ask chunks match here and stay out of the per-route budget.
export const LAZY_EXCLUDE = [];

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m?.[1] ?? m?.[2];
};

export function scriptsInHtml(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const src = tag.startsWith("<script")
      ? attr(tag, "src")
      : attr(tag, "rel") === "modulepreload"
        ? attr(tag, "href")
        : undefined;
    if (src) out.push(src.split("?")[0]);
  }
  return [...new Set(out)];
}

export function parseBudget(value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (value.trim() === "" || !Number.isFinite(n) || n <= 0)
    throw new Error(`BUDGET_KB must be a positive number, got "${value}"`);
  return n;
}

export function perfLevel(value) {
  if (value === undefined) return "error";
  if (value !== "warn" && value !== "error")
    throw new Error(`PERF_GATES must be warn or error, got "${value}"`);
  return value;
}

// Rolldown writes dynamic imports with backticks and lists their chunks in a
// `__vite__mapDeps` array of dist-root paths ("_astro/x.js", no leading slash).
const STATIC_IMPORT = /(?:\bfrom\s*|(?<![\w$.])import\s*)["'`]([^"'`]+\.js)["'`]/g;
// The `new URL("x.js", import.meta.url)` branch catches worker chunks.
const ANY_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)["'`]([^"'`]+\.js)["'`]/g;
const MAP_DEPS = /["'`](_astro\/[^"'`]+\.js)["'`]/g;

// Static `import ... from "x"` and `import "x"` only: the graph a page needs before it can run.
export function staticChunks(entries, read) {
  return walk(entries, read, STATIC_IMPORT);
}

// Follows static and dynamic imports; an on-demand chunk still ships in the build.
export function reachableChunks(entries, read) {
  return walk(entries, read, ANY_IMPORT, true);
}

function walk(entries, read, re, withMapDeps = false) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const path = queue.pop();
    if (seen.has(path) || LAZY_EXCLUDE.some((re) => re.test(path))) continue;
    seen.add(path);
    const code = read(path) ?? "";
    for (const m of code.matchAll(re))
      queue.push(m[1].startsWith("/") ? m[1] : posix.join(posix.dirname(path), m[1]));
    if (withMapDeps) for (const m of code.matchAll(MAP_DEPS)) queue.push(`/${m[1]}`);
  }
  return [...seen];
}

// Mirrors src/scenes/boot.ts (scenesToLoad, needsThread); budget.test.ts cross-checks them.
const SCENES = ["signal", "state", "career", "agents", "work", "title"];

export function mountedScenes(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<[a-z][^>]*\bdata-scene\s*=[^>]*>/gi)) {
    const name = attr(tag, "data-scene");
    if (!/\sdata-animate(?=[\s=>/])/.test(tag) || !SCENES.includes(name) || out.includes(name))
      continue;
    out.push(name);
  }
  return out;
}

function threadMounts(scenes) {
  return scenes.includes("signal") && ["state", "career", "agents"].some((n) => scenes.includes(n));
}

// Rolldown inlines each lazy import's chunk list as `__vite__mapDeps([i,..])`; drop the whole call.
function dropLazy(code, name) {
  const call = new RegExp(
    `[\\w$]+\\(\\(\\)=>import\\(\`[^\`]*\\b${name}\\b[^\`]*\`\\)(?:\\.then\\([^)]*\\))?,\\[[^\\]]*\\]\\)`,
    "g",
  );
  return code.replace(call, "void 0");
}

// Strips the lazy loaders a route's HTML never triggers, so the walk only reaches what can load.
function pruneEntry(code, scenes) {
  const list = code.match(/m\.f=\[([^\]]*)\]/)?.[1];
  if (list === undefined) return code;
  const deps = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  let out = code
    .replace(/__vite__mapDeps\(\[([\d,\s]*)\]\)/g, (_, ix) =>
      JSON.stringify(ix.split(",").map((i) => deps[Number(i)])),
    )
    .replace(/m\.f=\[[^\]]*\]/, "m.f=[]");
  for (const s of SCENES) if (!scenes.includes(s)) out = dropLazy(out, s);
  if (!scenes.length) out = dropLazy(out, "harness");
  if (!threadMounts(scenes)) out = dropLazy(out, "thread");
  return out;
}

// Like reachableChunks, minus the scene chunks this route's HTML can never mount.
export function routeChunks(html, entries, read) {
  const scenes = mountedScenes(html);
  return reachableChunks(entries, (p) => {
    const code = read(p);
    return code?.includes("__vite__mapDeps") ? pruneEntry(code, scenes) : code;
  });
}

export function htmlRoutes(dist) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name), `${rel}${e.name}/`);
      else if (e.name === "index.html") out.push(rel === "" ? "/" : `/${rel}`);
      else if (e.name.endsWith(".html")) out.push(`/${rel}${e.name}`);
    }
  };
  walk(dist, "");
  return out;
}

// Dev pages are not shipped content, so they carry no budget or Lighthouse floor.
export const budgetRoutes = (routes) => routes.filter((r) => !r.startsWith("/dev/"));

export function formationDataBytes(dist) {
  let n = 0;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".bin")) n += gzipSync(readFileSync(p)).length;
    }
  };
  try {
    walk(join(dist, "_astro"));
  } catch {
    // no _astro dir: nothing to count
  }
  return n;
}
