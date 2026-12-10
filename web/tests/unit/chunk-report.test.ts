import { describe, expect, it } from "vitest";
import { attribute, packageName } from "../../scripts/chunk-report.mjs";

describe("chunk report", () => {
  it("keeps the whole chunk in one row when a multi-source map has no sourcesContent", () =>
    expect(attribute({ sources: ["../src/a.ts", "../src/b.ts"] }, 500)).toEqual([
      { pkg: "(no sourcesContent)", bytes: 500 },
    ]));
  it("splits a chunk by source length", () =>
    expect(
      attribute(
        {
          sources: ["../node_modules/lenis/dist/lenis.mjs", "../src/lib/a.ts"],
          sourcesContent: ["x".repeat(300), "x".repeat(100)],
        },
        4000,
      ),
    ).toEqual([
      { pkg: "lenis", bytes: 3000 },
      { pkg: "src/lib/a.ts", bytes: 1000 },
    ]));

  it("names a package by its folder", () => {
    expect(packageName("../node_modules/lenis/dist/lenis.mjs")).toBe("lenis");
    expect(packageName("../node_modules/@scope/pkg/index.js")).toBe("@scope/pkg");
    expect(packageName("../src/lib/paths.ts")).toBe("src/lib/paths.ts");
  });

  it("merges sources of one package and sums to the gzip size", () => {
    const rows = attribute(
      {
        sources: ["../node_modules/lenis/a.js", "../node_modules/lenis/b.js", "../src/a.ts"],
        sourcesContent: ["x".repeat(100), "x".repeat(50), "x".repeat(150)],
      },
      3000,
    );
    expect(rows).toEqual([
      { pkg: "lenis", bytes: 1500 },
      { pkg: "src/a.ts", bytes: 1500 },
    ]);
    expect(rows.reduce((n: number, r: { bytes: number }) => n + r.bytes, 0)).toBe(3000);
  });

  it("falls back to one row when sources carry no content", () =>
    expect(attribute({ sources: ["../src/a.ts"] }, 500)).toEqual([{ pkg: "src/a.ts", bytes: 500 }]));
});
