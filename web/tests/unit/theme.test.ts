import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME } from "../../src/lib/theme";

const css = readFileSync("src/styles/global.css", "utf8");
const decl = (name: string) => css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();

describe("global.css theme tokens", () => {
  for (const key of ["ground", "text", "muted"] as const) {
    it(`--${key} is the dark token`, () => expect(decl(`--${key}`)).toBe(THEME[key]));
  }

  it("is dark only", () => {
    expect(css).not.toContain("prefers-color-scheme");
    expect(decl("color-scheme")).toBe("dark");
  });
});
