import { afterEach, describe, expect, it, vi } from "vitest";
import { readNames, writeNames } from "../../src/particles/pilot-names";

afterEach(() => vi.unstubAllGlobals());

describe("pilot names switch", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("is off until the pilot turns it on, and remembers the choice for the session", () => {
    vi.stubGlobal("sessionStorage", store());
    expect(readNames()).toBe(false);
    writeNames(true);
    expect(readNames()).toBe(true);
    writeNames(false);
    expect(readNames()).toBe(false);
  });

  it("stays off, without throwing, when storage is blocked", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(readNames()).toBe(false);
    expect(() => writeNames(true)).not.toThrow();
  });
});
