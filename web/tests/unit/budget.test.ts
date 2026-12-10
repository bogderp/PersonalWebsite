import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LAZY_EXCLUDE,
  htmlRoutes,
  parseBudget,
  perfLevel,
  reachableChunks,
  scriptsInHtml,
  staticChunks,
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

  it("follows only static imports for the initial graph", () => {
    const files: Record<string, string> = {
      "/_astro/b.js": 'import"./c.js";const m=()=>import("./d.js")',
      "/_astro/c.js": 'export{x}from"./e.js"',
      "/_astro/d.js": "",
      "/_astro/e.js": "",
    };
    expect(staticChunks(["/_astro/b.js"], (p: string) => files[p]).sort()).toEqual([
      "/_astro/b.js",
      "/_astro/c.js",
      "/_astro/e.js",
    ]);
  });

  describe("rolldown entry chunk shape", () => {
    const files: Record<string, string> = {
      "/_astro/entry.js":
        'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["_astro/signal.js","_astro/split.js"])))=>i.map(i=>d[i]);\nimport{t as e}from"./preload.js";var a={signal:()=>e(()=>import(`./signal.js`).then(e=>e.scene),__vite__mapDeps([0,1]))};',
      "/_astro/preload.js": "",
      "/_astro/signal.js": "",
      "/_astro/split.js": "",
    };
    const read = (p: string) => files[p];

    it("counts backtick dynamic imports and mapDeps targets in the total", () =>
      expect(reachableChunks(["/_astro/entry.js"], read).sort()).toEqual([
        "/_astro/entry.js",
        "/_astro/preload.js",
        "/_astro/signal.js",
        "/_astro/split.js",
      ]));

    it("keeps dynamic imports and mapDeps out of the initial graph", () =>
      expect(staticChunks(["/_astro/entry.js"], read).sort()).toEqual([
        "/_astro/entry.js",
        "/_astro/preload.js",
      ]));
  });

  it("reads single-quoted attributes", () =>
    expect(scriptsInHtml("<script type='module' src='/_astro/a.js'></script>")).toEqual([
      "/_astro/a.js",
    ]));

  it.each(["abc", "0", "-5", ""])("rejects BUDGET_KB=%j", (v) =>
    expect(() => parseBudget(v, 90)).toThrow(/positive number/),
  );
  it("defaults an unset budget", () => expect(parseBudget(undefined, 90)).toBe(90));

  it("warns by default in phase 2", () => expect(perfLevel(undefined)).toBe("warn"));
  it.each(["warn", "error"] as const)("accepts PERF_GATES=%s", (v) =>
    expect(perfLevel(v)).toBe(v),
  );
  it("rejects an unknown PERF_GATES", () =>
    expect(() => perfLevel("off")).toThrow(/warn or error/));
});
