import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME } from "../../src/lib/theme";

const css = readFileSync("src/styles/global.css", "utf8");
const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
const darkBlock = css.slice(darkStart, css.indexOf("\n}\n", darkStart));
const lightBlock = css.slice(0, darkStart);

const decl = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();

describe("global.css theme tokens", () => {
  for (const [name, key] of [
    ["--ground", "ground"],
    ["--text", "text"],
    ["--muted", "muted"],
  ] as const) {
    it(`${name} is dark under prefers-color-scheme: dark and light otherwise`, () => {
      expect(darkStart).toBeGreaterThan(-1);
      expect(decl(darkBlock, name)).toBe(THEME.dark[key]);
      expect(decl(lightBlock, name)).toBe(THEME.light[key]);
    });
  }

  it("--c1 and --c2 resolve from the per-scheme pairs", () => {
    expect(decl(lightBlock, "--c1")).toBe("var(--c1-light)");
    expect(decl(darkBlock, "--c1")).toBe("var(--c1-dark)");
    expect(decl(lightBlock, "--c2")).toBe("var(--c2-light)");
    expect(decl(darkBlock, "--c2")).toBe("var(--c2-dark)");
  });
});
