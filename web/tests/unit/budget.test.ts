import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script, no types
import {
  LAZY_EXCLUDE,
  htmlRoutes,
  reachableChunks,
  scriptsInHtml,
} from "../../scripts/budget-lib.mjs";

describe("budget lib", () => {
  it("finds module scripts and modulepreloads in any attribute order", () =>
    expect(
      scriptsInHtml(
        '<link href="/_astro/a.js" rel="modulepreload"><script type="module" src="/_astro/b.js"></script>',
      ),
    ).toEqual(["/_astro/a.js", "/_astro/b.js"]));

  it("follows static and dynamic imports between chunks", () => {
    const files: Record<string, string> = {
      "/_astro/b.js": 'import"./c.js";const m=()=>import("./d.js")',
      "/_astro/c.js": "",
      "/_astro/d.js": 'import{x}from"./c.js"',
    };
    expect(reachableChunks(["/_astro/b.js"], (p: string) => files[p]).sort()).toEqual([
      "/_astro/b.js",
      "/_astro/c.js",
      "/_astro/d.js",
    ]);
  });

  it("lists every HTML route in dist", () => {
    const dir = mkdtempSync(join(tmpdir(), "dist-"));
    mkdirSync(join(dir, "about"));
    writeFileSync(join(dir, "index.html"), "");
    writeFileSync(join(dir, "about", "index.html"), "");
    writeFileSync(join(dir, "404.html"), "");
    writeFileSync(join(dir, "resume.pdf"), "");
    expect(htmlRoutes(dir).sort()).toEqual(["/", "/404.html", "/about/"]);
  });

  it("exports an empty lazy-chunk exclusion list", () => expect(LAZY_EXCLUDE).toEqual([]));
});
