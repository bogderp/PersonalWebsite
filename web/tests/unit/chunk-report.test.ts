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
          sources: ["../node_modules/gsap/Flip.js", "../src/scenes/career.ts"],
          sourcesContent: ["x".repeat(300), "x".repeat(100)],
        },
        4000,
      ),
    ).toEqual([
      { pkg: "gsap/Flip", bytes: 3000 },
      { pkg: "src/scenes/career.ts", bytes: 1000 },
    ]));

  it("names a package by its folder, a gsap plugin by its file", () => {
    expect(packageName("../node_modules/lenis/dist/lenis.mjs")).toBe("lenis");
    expect(packageName("../node_modules/gsap/MotionPathPlugin.js")).toBe("gsap/MotionPathPlugin");
    expect(packageName("../node_modules/@scope/pkg/index.js")).toBe("@scope/pkg");
    expect(packageName("../src/lib/paths.ts")).toBe("src/lib/paths.ts");
  });

  it("merges sources of one package and sums to the gzip size", () => {
    const rows = attribute(
      {
        sources: ["../node_modules/gsap/gsap-core.js", "../node_modules/gsap/index.js", "../src/a.ts"],
        sourcesContent: ["x".repeat(100), "x".repeat(50), "x".repeat(150)],
      },
      3000,
    );
    expect(rows).toEqual([
      { pkg: "gsap", bytes: 1500 },
      { pkg: "src/a.ts", bytes: 1500 },
    ]);
    expect(rows.reduce((n: number, r: { bytes: number }) => n + r.bytes, 0)).toBe(3000);
  });

  it("falls back to one row when sources carry no content", () =>
    expect(attribute({ sources: ["../src/a.ts"] }, 500)).toEqual([{ pkg: "src/a.ts", bytes: 500 }]));
});
