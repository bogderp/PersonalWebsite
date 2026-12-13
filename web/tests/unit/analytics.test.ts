import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { envPayload, isContactLink, sendEnv, onBeat, onEgg, resetForTest, track } from "../../src/lib/analytics";

const beatEl = (id: string, act: string) => ({ id, closest: () => ({ id: act }) }) as unknown as Element;
let umami: { track: ReturnType<typeof vi.fn> };

beforeEach(() => {
  resetForTest();
  umami = { track: vi.fn() };
  vi.stubGlobal("window", { umami });
  vi.stubGlobal("navigator", { doNotTrack: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("analytics", () => {
  it("fires beat once per beat per page view", () => {
    const el = beatEl("work-a", "work");
    onBeat({ index: 3, el });
    onBeat({ index: 3, el });
    onBeat({ index: 4, el: beatEl("work-b", "work") });
    expect(umami.track).toHaveBeenCalledTimes(2);
    expect(umami.track).toHaveBeenCalledWith("beat", { act: "work", index: 3, id: "work-a" });
  });

  it("uses the act id for an act's first beat, which has no id of its own", () => {
    onBeat({ index: 0, el: beatEl("", "intro") });
    expect(umami.track).toHaveBeenCalledWith("beat", { act: "intro", index: 0, id: "intro" });
  });

  it("env: director on means webgl2 on the story path without probing", () => {
    const probe = vi.fn(() => false);
    expect(envPayload(true, false, probe)).toEqual({ gl: "webgl2", motion: "full", path: "story" });
    expect(probe).not.toHaveBeenCalled();
  });

  it("env: reduced motion with GL is fallback+webgl2; no GL is none", () => {
    expect(envPayload(false, true, () => true)).toEqual({ gl: "webgl2", motion: "reduced", path: "fallback" });
    expect(envPayload(false, false, () => false)).toEqual({ gl: "none", motion: "full", path: "fallback" });
  });

  it("sends env once per page view", () => {
    const p = envPayload(false, false, () => false);
    sendEnv(p);
    sendEnv(p);
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("env", { gl: "none", motion: "full", path: "fallback" });
  });

  it("fires egg once", () => {
    onEgg();
    onEgg();
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("egg", { id: "pilot" });
  });

  it("no-ops without umami or under Do Not Track", () => {
    vi.stubGlobal("window", {});
    expect(() => track("beat")).not.toThrow();
    vi.stubGlobal("window", { umami });
    vi.stubGlobal("navigator", { doNotTrack: "1" });
    track("beat");
    expect(umami.track).not.toHaveBeenCalled();
  });

  it("swallows tracker errors", () => {
    umami.track.mockImplementation(() => {
      throw new Error("x");
    });
    expect(() => track("beat")).not.toThrow();
  });

  it("recognises the header Contact link", () => {
    const a = { closest: (s: string) => (s === "header" ? {} : null), textContent: " Contact ", hash: "#end" };
    expect(isContactLink(a as unknown as HTMLAnchorElement)).toBe(true);
    expect(isContactLink({ ...a, textContent: "About" } as unknown as HTMLAnchorElement)).toBe(false);
  });
});
