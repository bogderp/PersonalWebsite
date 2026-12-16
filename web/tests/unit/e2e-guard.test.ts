import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Gating e2e may not depend on machine speed: a slow runner takes longer, never fails. Time that matters to an
// assertion passes on the page clock (page.clock.runFor); real async work (boot, builds, network) is awaited on a
// readiness signal with `timeout: READY`. No spec names a duration: the config's expect and test timeouts are the
// only hang detectors, sized from the 6x-throttled software-GL proof run, not from any animation's length.
const root = fileURLToPath(new URL("../e2e/", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "hardware" ? [] : files(p);
    return p.endsWith(".ts") ? [p] : [];
  });
const gating = files(root).map((p) => ({ name: relative(root, p), src: readFileSync(p, "utf8") }));

const lines = (src: string, re: RegExp) => src.split("\n").flatMap((l, i) => (re.test(l) ? [`${i + 1}: ${l.trim()}`] : []));

describe("gating e2e never waits on the machine's speed", () => {
  it("finds the gating specs", () => {
    expect(files(root).filter((f) => f.endsWith(".spec.ts")).length).toBeGreaterThan(25);
  });

  for (const { name, src } of gating) {
    it(`${name}: no fixed sleeps`, () => {
      expect(lines(src, /\.waitForTimeout\(/)).toEqual([]);
    });

    it(`${name}: the only explicit timeout is READY (a readiness signal)`, () => {
      const bad = lines(src, /timeout\s*[:=]\s*[\w_]+/i).filter((l) => [...l.matchAll(/timeout\s*[:=]\s*([\w_]+)/gi)].some(([, v]) => v !== "READY"));
      expect(bad).toEqual([]);
    });

    it(`${name}: the page clock is installed through installClock, which keeps the real performance entries`, () => {
      expect(name === "fixtures.ts" ? [] : lines(src, /clock\.install\(/)).toEqual([]);
    });

    it(`${name}: no per-test time budget; the config's test timeout is the one hang detector`, () => {
      expect(lines(src, /test\.setTimeout\(|describe\.configure\(\{[^}]*timeout/)).toEqual([]);
    });
  }
});
