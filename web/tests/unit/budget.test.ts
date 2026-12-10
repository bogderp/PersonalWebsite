import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { needsThread, scenesToLoad } from "../../src/scenes/boot";
import {
  LAZY_EXCLUDE,
  budgetRoutes,
  formationDataBytes,
  htmlRoutes,
  mountedScenes,
  parseBudget,
  perfLevel,
  reachableChunks,
  routeChunks,
  scriptsInHtml,
  staticChunks,
} from "../../scripts/budget-lib.mjs";

describe("budget lib", () => {
  it("counts worker chunks", () => {
    const files: Record<string, string> = {
      "/_astro/a.js": 'new Worker(new URL("./w.js",import.meta.url),{type:"module"})',
      "/_astro/w.js": "",
    };
    expect(reachableChunks(["/_astro/a.js"], (p: string) => files[p]).sort()).toEqual([
      "/_astro/a.js",
      "/_astro/w.js",
    ]);
  });

  it("sums gzip of formation data", () => {
    const dir = mkdtempSync(join(tmpdir(), "dist-"));
    mkdirSync(join(dir, "_astro", "sub"), { recursive: true });
    writeFileSync(join(dir, "_astro", "x.bin"), Buffer.alloc(10_000));
    writeFileSync(join(dir, "_astro", "sub", "y.js"), "ignored");
    const n = formationDataBytes(dir);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(10_000);
  });

  it("is zero without formation data", () =>
    expect(formationDataBytes(mkdtempSync(join(tmpdir(), "dist-")))).toBe(0));

  it("skips dev routes", () =>
    expect(budgetRoutes(["/", "/dev/particles/", "/about/"])).toEqual(["/", "/about/"]));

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

  it("errors by default after phase 2b", () => expect(perfLevel(undefined)).toBe("error"));
  it.each(["warn", "error"] as const)("accepts PERF_GATES=%s", (v) =>
    expect(perfLevel(v)).toBe(v),
  );
  it("rejects an unknown PERF_GATES", () =>
    expect(() => perfLevel("off")).toThrow(/warn or error/));
});

describe("per-route reachability", () => {
  const entry =
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["_astro/signal.A.js","_astro/split.A.js","_astro/work.A.js","_astro/draw.A.js","_astro/harness.A.js","_astro/thread.A.js"])))=>i.map(i=>d[i]);\nimport{t as e}from"./preload.js";var a={signal:()=>e(()=>import(`./signal.A.js`).then(e=>e.scene),__vite__mapDeps([0,1])),work:()=>e(()=>import(`./work.A.js`).then(e=>e.scene),__vite__mapDeps([2,3]))};async function o(){let[n,r,s]=await Promise.all([e(()=>import(`./harness.A.js`),__vite__mapDeps([4])),Promise.all(i.map(e=>a[e]())),o?e(()=>import(`./thread.A.js`).then(e=>e.thread),__vite__mapDeps([5,3])):void 0])}';
  const files: Record<string, string> = {
    "/_astro/entry.js": entry,
    "/_astro/preload.js": "",
    "/_astro/signal.A.js": "",
    "/_astro/split.A.js": "",
    "/_astro/work.A.js": "",
    "/_astro/draw.A.js": "",
    "/_astro/harness.A.js": "",
    "/_astro/thread.A.js": "",
  };
  const read = (p: string) => files[p];
  const page = (...scenes: string[]) =>
    `<script type="module" src="/_astro/entry.js"></script>` + scenes.join("");
  const chunks = (html: string) => routeChunks(html, scriptsInHtml(html), read).sort();
  const base = ["/_astro/entry.js", "/_astro/preload.js"];
  const root = (name: string, extra = " data-animate") => `<div data-scene="${name}"${extra}>`;

  it("counts only the entry on a page with no mounted scene", () =>
    expect(chunks(page(root("career", " data-frame=\"final\"")))).toEqual(base));

  it("ignores scene roots without data-animate", () =>
    expect(chunks(page(root("work", "")))).toEqual(base));

  it("counts a mounted scene, the harness and the scene's shared chunks", () =>
    expect(chunks(page(root("work")))).toEqual(
      [...base, "/_astro/draw.A.js", "/_astro/harness.A.js", "/_astro/work.A.js"].sort(),
    ));

  it("accepts data-animate with a value", () =>
    expect(chunks(page(root("work", ' data-animate="true"')))).toContain("/_astro/work.A.js"));

  it("loads the thread only when the hero and a later scene mount together", () => {
    expect(chunks(page(root("signal")))).not.toContain("/_astro/thread.A.js");
    expect(chunks(page(root("work")))).not.toContain("/_astro/thread.A.js");
    expect(chunks(page(root("signal"), root("state")))).toContain("/_astro/thread.A.js");
  });

  it("agrees with boot.ts on which scenes mount and when the thread loads", () => {
    const names = ["signal", "state", "career"] as const;
    const roots = names.map((n) => ({
      getAttribute: (a: string) => (a === "data-scene" ? n : a === "data-animate" ? "" : null),
    }));
    expect(scenesToLoad(roots, false)).toEqual([...names]);
    expect(needsThread([...names])).toBe(true);
    expect(mountedScenes(page(...names.map((n) => root(n))))).toEqual([...names]);
  });
});
