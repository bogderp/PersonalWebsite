import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, PARAMS } from "../../src/particles/debug-registry";

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.(ts|astro|js|mjs)$/.test(f) ? [join(d, f)] : []));

// Receivers that hold the page query; a literal name read from one is a URL param.
const READ = /(?:URLSearchParams\([^)]*\)|\bq|searchParams)\.(?:get|has|set)\(\s*["'](\w+)["']/g;

describe("param registry", () => {
  it("lists every URL param read in src", () => {
    const found = new Set<string>();
    for (const f of walk(join(__dirname, "../../src"))) for (const m of readFileSync(f, "utf8").matchAll(READ)) found.add(m[1]!);
    const known = new Set(PARAMS.map((p) => p.name));
    expect([...found].filter((n) => !known.has(n))).toEqual([]);
  });

  it("finds the params the scan is meant to catch", () => {
    const names = new Set(PARAMS.map((p) => p.name));
    for (const n of ["dots", "layout", "mfg", "pilot", "cam", "debug", "riddle"]) expect(names.has(n)).toBe(true);
  });

  it("has unique names, a known group and a description", () => {
    expect(new Set(PARAMS.map((p) => p.name)).size).toBe(PARAMS.length);
    for (const p of PARAMS) {
      expect(GROUPS).toContain(p.group);
      expect(p.description.length).toBeGreaterThan(0);
    }
  });
});
