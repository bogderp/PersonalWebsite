import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARAMS, SECTIONS, type ParamDef } from "../../src/particles/debug-registry";
import { LIVE_KEYS } from "../../src/particles/studio";

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.(ts|astro|js|mjs)$/.test(f) ? [join(d, f)] : []));

// Receivers that hold the page query; a literal name read from one is a URL param.
const READ = /(?:URLSearchParams\([^)]*\)|\bq|searchParams)\.(?:get|has|set)\(\s*["'](\w+)["']/g;

// Loose on purpose: a hand-written entry that skips the type still has to pass at runtime.
const binding = (p: ParamDef) => {
  const e = p as { live?: unknown; bootOnly?: unknown };
  const live = e.live === true;
  const boot = typeof e.bootOnly === "string" && e.bootOnly.trim().length >= 12;
  return live === boot ? "neither or both" : live ? "live" : "bootOnly";
};

describe("param registry", () => {
  it("lists every URL param read in src, each live in the studio or saying why it needs a reload", () => {
    const found = new Set<string>();
    for (const f of walk(join(__dirname, "../../src"))) for (const m of readFileSync(f, "utf8").matchAll(READ)) found.add(m[1]!);
    const byName = new Map(PARAMS.map((p) => [p.name, p]));
    expect([...found].filter((n) => !byName.has(n))).toEqual([]);
    expect([...found].filter((n) => binding(byName.get(n)!) === "neither or both")).toEqual([]);
  });

  it("rejects an entry with neither a live binding nor a bootOnly reason", () => {
    const bare = { name: "x", values: "flag", description: "d", section: "Debug" } as unknown as ParamDef;
    expect(binding(bare)).toBe("neither or both");
    expect(PARAMS.filter((p) => binding(p) === "neither or both").map((p) => p.name)).toEqual([]);
  });

  it("wires every studio control to a live param and every live param to a control", () => {
    const live = PARAMS.filter((p) => binding(p) === "live").map((p) => p.name);
    expect([...live].sort()).toEqual([...LIVE_KEYS].sort());
  });

  it("finds the params the scan is meant to catch", () => {
    const names = new Set(PARAMS.map((p) => p.name));
    for (const n of ["dots", "layout", "pilot", "cam", "debug"]) expect(names.has(n)).toBe(true);
  });

  it("has unique names, a known section and a description", () => {
    expect(new Set(PARAMS.map((p) => p.name)).size).toBe(PARAMS.length);
    for (const p of PARAMS) {
      expect(SECTIONS).toContain(p.section);
      expect(p.description.length).toBeGreaterThan(0);
    }
  });
});
