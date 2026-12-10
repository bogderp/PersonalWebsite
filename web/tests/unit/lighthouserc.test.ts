import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const path = require.resolve("../../lighthouserc.cjs");

function load(level: string) {
  process.env.PERF_GATES = level;
  delete require.cache[path];
  return require(path);
}

afterEach(() => {
  delete process.env.PERF_GATES;
  delete require.cache[path];
});

describe("lighthouserc", () => {
  it.each(["warn", "error"])("puts performance, CLS and LCP at %s", (level) => {
    const a = load(level).ci.assert.assertMatrix[1].assertions;
    for (const k of [
      "categories:performance",
      "cumulative-layout-shift",
      "largest-contentful-paint",
    ])
      expect(a[k][0]).toBe(level);
  });

  it.each(["warn", "error"])("keeps accessibility and best-practices blocking at %s", (level) => {
    const a = load(level).ci.assert.assertMatrix[1].assertions;
    expect([a["categories:accessibility"][0], a["categories:best-practices"][0]]).toEqual([
      "error",
      "error",
    ]);
  });

  const entryFor = (url: string) =>
    load("error").ci.assert.assertMatrix.find((e: { matchingUrlPattern: string }) =>
      new RegExp(e.matchingUrlPattern).test(url),
    );

  it("holds / to 0.90 and every other route to 0.95", () => {
    expect(entryFor("http://localhost/index.html").assertions["categories:performance"]).toEqual([
      "error",
      { minScore: 0.9 },
    ]);
    expect(
      entryFor("http://localhost/about/index.html").assertions["categories:performance"],
    ).toEqual(["error", { minScore: 0.95 }]);
  });

  it("matches real LHCI URLs with a port to the intended entry", () => {
    const perf = (u: string) => entryFor(u).assertions["categories:performance"][1].minScore;
    expect(perf("http://localhost:64166/index.html")).toBe(0.9);
    expect(perf("http://localhost:64166/404.html")).toBe(0.95);
    expect(perf("http://localhost:64166/about/index.html")).toBe(0.95);
  });

  it("each URL matches exactly one matrix entry", () => {
    const m = load("error").ci.assert.assertMatrix;
    for (const u of [
      "http://localhost/index.html",
      "http://localhost/about/index.html",
      "http://localhost/404.html",
      "http://localhost:64166/index.html",
      "http://localhost:64166/about/index.html",
      "http://localhost:64166/404.html",
    ])
      expect(
        m.filter((e: { matchingUrlPattern: string }) =>
          new RegExp(e.matchingUrlPattern).test(u),
        ),
      ).toHaveLength(1);
  });

  it("keeps accessibility, best-practices, CLS and LCP blocking everywhere", () => {
    for (const e of load("error").ci.assert.assertMatrix) {
      const a = e.assertions;
      expect(a["categories:accessibility"]).toEqual(["error", { minScore: 0.95 }]);
      expect(a["categories:best-practices"]).toEqual(["error", { minScore: 0.95 }]);
      expect(a["cumulative-layout-shift"]).toEqual(["error", { maxNumericValue: 0.02 }]);
      expect(a["largest-contentful-paint"]).toEqual(["error", { maxNumericValue: 1500 }]);
    }
  });
});
