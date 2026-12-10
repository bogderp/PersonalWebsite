import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../src/particles");
const FORBIDDEN = /from\s+["'](?:(?:\.\.\/)+(?:lib|content|pages)(?:\/|["'])|astro:content)/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|astro)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("particles library boundary", () => {
  it("imports nothing from the site (lib, content, pages, astro:content)", () => {
    const bad = files(ROOT).filter((f) => FORBIDDEN.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
  it("sees the files it scans", () => {
    expect(files(ROOT).length).toBeGreaterThan(10);
  });
});
