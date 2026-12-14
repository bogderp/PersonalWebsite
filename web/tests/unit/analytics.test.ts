import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  envPayload,
  isContactLink,
  onBeat,
  onDrag,
  onEgg,
  outboundName,
  resetForTest,
  screenName,
  sendFallback,
  startDwell,
  track,
} from "../../src/lib/analytics";
import { flattenStory } from "../../src/lib/story";

const beatEl = (id: string, act: string, screen: number, extra: Record<string, unknown> = {}) =>
  ({ id, dataset: { screen: String(screen) }, closest: () => ({ id: act }), querySelector: () => null, ...extra }) as unknown as Element;
let umami: { track: ReturnType<typeof vi.fn> };

beforeEach(() => {
  resetForTest();
  umami = { track: vi.fn() };
  vi.stubGlobal("window", { umami, setInterval: globalThis.setInterval.bind(globalThis) });
  vi.stubGlobal("navigator", { doNotTrack: null });
  vi.stubGlobal("document", {
    querySelector: () => ({ textContent: " Side projects " }),
    documentElement: { dataset: { gl: "on" } },
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => vi.unstubAllGlobals());

describe("analytics", () => {
  it("names a screen event with a zero-padded order and the rail label", () => {
    onBeat({ index: 3, el: beatEl("work-a", "work", 3) });
    expect(umami.track).toHaveBeenCalledWith(
      "Screen 03 · Side projects",
      expect.objectContaining({ act: "work", index: 3, id: "work-a", screen: 3 }),
    );
  });

  it("fires one event per screen, so beats that share a screen count once", () => {
    onBeat({ index: 3, el: beatEl("a", "work", 4) });
    onBeat({ index: 4, el: beatEl("b", "work", 4) });
    onBeat({ index: 3, el: beatEl("a", "work", 4) });
    expect(umami.track).toHaveBeenCalledTimes(1);
  });

  it("puts gl, motion and path on the first screen event only", () => {
    onBeat({ index: 0, el: beatEl("", "intro", 1) });
    onBeat({ index: 1, el: beatEl("x", "intro", 2) });
    expect(umami.track.mock.calls[0]![1]).toMatchObject({ gl: "webgl2", motion: "full", path: "story" });
    expect(umami.track.mock.calls[1]![1]).not.toHaveProperty("gl");
  });

  it("uses the act id for an act's first beat, which has no id of its own", () => {
    onBeat({ index: 0, el: beatEl("", "intro", 1) });
    expect(umami.track.mock.calls[0]![1]).toMatchObject({ act: "intro", id: "intro" });
  });

  it("sends Reached the end once, on the screen holding the contact form", () => {
    const end = beatEl("end", "contact", 9, { querySelector: (s: string) => (s === ".say-hello" ? {} : null) });
    onBeat({ index: 8, el: end });
    expect(umami.track).toHaveBeenCalledWith("Reached the end", { screen: 9 });
  });

  it("keeps screen names within Umami's 50 character limit", () => {
    expect(screenName(7, "x".repeat(80)).length).toBe(50);
    expect(screenName(7, "Short")).toBe("Screen 07 · Short");
  });

  it("numbers consecutive pillars beats as one screen", () => {
    const beat = (id: string, formation: string) => ({ id, formation, kicker: "", heading: id, body: "" });
    const story = { acts: [{ id: "a", title: "A", beats: [beat("1", "name"), beat("2", "pillars"), beat("3", "pillars"), beat("4", "skyline")] }] };
    const flat = flattenStory(story as unknown as Parameters<typeof flattenStory>[0]);
    expect(flat.map((f) => f.screen)).toEqual([1, 2, 2, 3]);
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

  it("sends nothing about the environment on the normal story path", () => {
    sendFallback(envPayload(true, false, () => false));
    expect(umami.track).not.toHaveBeenCalled();
  });

  it("names the no-3D and reduced-motion fallbacks once", () => {
    sendFallback(envPayload(false, false, () => false));
    sendFallback(envPayload(false, false, () => false));
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("No 3D (fallback)", { gl: "none", motion: "full" });
    resetForTest();
    umami.track.mockClear();
    sendFallback(envPayload(false, true, () => true));
    expect(umami.track).toHaveBeenCalledWith("Reduced motion (no 3D)", { gl: "webgl2", motion: "reduced" });
  });

  it("fires Found the helicopter once", () => {
    onEgg();
    onEgg();
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("Found the helicopter", { id: "pilot", screen: 0 });
  });

  it("fires the model drag once per page view", () => {
    onDrag();
    onDrag();
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("Dragged the 3D model", { screen: 0 });
  });

  it("names outbound links by host and ignores same-site links", () => {
    expect(outboundName("https://www.github.com/x", "soap.pozderca.com")).toBe("Outbound · github.com");
    expect(outboundName("https://soap.pozderca.com/about", "soap.pozderca.com")).toBeNull();
    expect(outboundName("/work/x", "soap.pozderca.com")).toBeNull();
    expect(outboundName("tel:123", "soap.pozderca.com")).toBeNull();
  });

  it("fires dwell milestones on visible seconds only", () => {
    vi.useFakeTimers();
    let state = "visible";
    vi.stubGlobal("document", { get visibilityState() { return state; } });
    startDwell();
    vi.advanceTimersByTime(30_000);
    state = "hidden";
    vi.advanceTimersByTime(120_000);
    expect(umami.track).not.toHaveBeenCalled();
    state = "visible";
    vi.advanceTimersByTime(30_000);
    expect(umami.track).toHaveBeenCalledExactlyOnceWith("Stayed 1 min", { seconds: 60 });
    vi.useRealTimers();
  });

  it("no-ops without umami or under Do Not Track", () => {
    vi.stubGlobal("window", {});
    expect(() => track("x")).not.toThrow();
    vi.stubGlobal("window", { umami, setInterval: globalThis.setInterval.bind(globalThis) });
    vi.stubGlobal("navigator", { doNotTrack: "1" });
    track("x");
    expect(umami.track).not.toHaveBeenCalled();
  });

  it("swallows tracker errors", () => {
    umami.track.mockImplementation(() => {
      throw new Error("x");
    });
    expect(() => track("x")).not.toThrow();
  });

  it("recognises the header Contact link", () => {
    const a = { closest: (s: string) => (s === "header" ? {} : null), textContent: " Contact ", hash: "#end" };
    expect(isContactLink(a as unknown as HTMLAnchorElement)).toBe(true);
    expect(isContactLink({ ...a, textContent: "About" } as unknown as HTMLAnchorElement)).toBe(false);
  });
});
