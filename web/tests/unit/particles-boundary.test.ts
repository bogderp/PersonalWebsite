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

describe("particles library boundary", () => {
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
