import { describe, expect, it, vi } from "vitest";
import { isChunkError, reloadOnce } from "../../src/lib/chunk";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("reloadOnce", () => {
  it("reloads the first time and never again in the same session", () => {
    const store = mem(), reload = vi.fn();
    expect(reloadOnce(store, reload)).toBe(true);
    expect(reloadOnce(store, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("does not reload without storage", () => {
    const reload = vi.fn();
    expect(reloadOnce(null, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("isChunkError", () => {
  it("matches the browsers' stale-chunk messages only", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: /_astro/cheats.js"))).toBe(true);
    expect(isChunkError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkError(new Error("boom"))).toBe(false);
  });
});
