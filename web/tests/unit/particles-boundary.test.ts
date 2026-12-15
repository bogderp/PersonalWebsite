import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../src/particles");
const SPEC = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|astro)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

// Static, side-effect and dynamic imports; only relative paths inside the library are allowed.
function violations(file: string, src: string): string[] {
  return [...src.matchAll(SPEC)]
    .map((m) => m[1]!)
    .filter((s) => (s.startsWith(".") ? !(resolve(dirname(file), s) + sep).startsWith(ROOT + sep) : s.startsWith("astro:")))
    .map((s) => `${file}: ${s}`);
}

const SRC = resolve(import.meta.dirname, "../../src");
// The only modules outside code may import; each has a header saying who it is for.
const ENTRIES = ["index", "loaders", "static", "dev", "testhooks"];

function outsideFiles(dir: string): string[] {
  return files(dir).filter((f) => !(f + sep).startsWith(ROOT + sep));
}

// Any specifier that resolves into src/particles but not to an entry module.
function deepImports(file: string, src: string): string[] {
  return [...src.matchAll(SPEC)]
    .map((m) => m[1]!)
    .filter((s) => s.startsWith("."))
    .filter((s) => {
      const abs = resolve(dirname(file), s);
      if (abs !== ROOT && !abs.startsWith(ROOT + sep)) return false;
      const rel = abs.slice(ROOT.length + 1).replace(/\.(ts|js)$/, "");
      return rel !== "" && !ENTRIES.includes(rel);
    })
    .map((s) => `${file}: ${s}`);
}

describe("particles library boundary", () => {
  it("outside code imports only the documented entries", () => {
    expect(outsideFiles(SRC).flatMap((f) => deepImports(f, readFileSync(f, "utf8")))).toEqual([]);
  });
  it("flags deep imports into the library but allows entries", () => {
    const f = join(SRC, "scenes/x.ts");
    for (const src of [
      'import { a } from "../particles/ground";',
      'import type { T } from "../particles/types";',
      'const m = await import("../particles/director");',
      'export * from "../particles/formations/sky";',
      'import "../particles/warm-gl";',
    ])
      expect(deepImports(f, src), src).toHaveLength(1);
    expect(deepImports(f, 'import { a } from "../particles"; import("../particles/loaders"); import "../particles/static";')).toEqual([]);
    expect(deepImports(f, 'import "../lib/theme"; import("../particles/dev");')).toEqual([]);
  });
  it("imports nothing from outside src/particles (relative paths, astro:*)", () => {
    expect(files(ROOT).flatMap((f) => violations(f, readFileSync(f, "utf8")))).toEqual([]);
  });
  it("flags static, side-effect and dynamic imports that leave the library", () => {
    const f = join(ROOT, "x.ts");
    for (const src of [
      'import { a } from "../lib/theme";',
      'import "../lib/theme";',
      'const m = await import("../../lib/theme");',
      'import type { T } from "../scenes/tier";',
      'import c from "astro:content";',
      'export * from "../content/x";',
    ])
      expect(violations(f, src), src).toHaveLength(1);
    expect(violations(f, 'import { a } from "./rand"; import("./formations/x");')).toEqual([]);
  });
  it("sees the files it scans", () => {
    expect(files(ROOT).length).toBeGreaterThan(10);
  });
});
