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
    const a = load(level).ci.assert.assertions;
    for (const k of [
      "categories:performance",
      "cumulative-layout-shift",
      "largest-contentful-paint",
    ])
      expect(a[k][0]).toBe(level);
  });

  it.each(["warn", "error"])("keeps accessibility and best-practices blocking at %s", (level) => {
    const a = load(level).ci.assert.assertions;
    expect([a["categories:accessibility"][0], a["categories:best-practices"][0]]).toEqual([
      "error",
      "error",
    ]);
  });
});
