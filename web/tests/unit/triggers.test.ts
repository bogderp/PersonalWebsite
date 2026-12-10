import { describe, expect, it } from "vitest";
import { MEDIA, triggerConfig } from "../../src/scenes/triggers";

const base = { pinHeight: 500, viewportHeight: 900, wide: true };

describe("triggerConfig", () => {
  it.each(["hero", "pinned", "inline", "aside"] as const)("never pins %s on mobile", (kind) =>
    expect(triggerConfig({ ...base, kind, mode: "mobile", wide: false }).pin).toBe(false));
  it("pins a scene that fits on desktop", () =>
    expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop" })).toEqual({
      pin: true,
      pinSpacing: true,
      start: "top top",
      end: "+=150%",
      scrub: 0.6,
    }));
  it("scrubs inline when the section is taller than the viewport less 96px", () =>
    expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop", pinHeight: 805 })).toEqual({
      pin: false,
      pinSpacing: false,
      start: "top 85%",
      end: "top 35%",
      scrub: 0.6,
    }));
  it("uses the scene's pin length", () =>
    expect(triggerConfig({ ...base, kind: "pinned", mode: "desktop", length: 3 }).end).toBe("+=300%"));
  it("pins an aside only from 1024", () => {
    expect(triggerConfig({ ...base, kind: "aside", mode: "desktop" })).toEqual({
      pin: true,
      pinSpacing: false,
      start: "top top+=96",
      end: "bottom bottom",
      scrub: 0.6,
    });
    expect(triggerConfig({ ...base, kind: "aside", mode: "desktop", wide: false }).pin).toBe(false);
  });
  it("never pins the hero", () =>
    expect(triggerConfig({ ...base, kind: "hero", mode: "desktop" })).toMatchObject({
      pin: false,
      start: 0,
      end: "bottom top",
    }));
  it("gates both modes on no-preference", () => {
    expect(MEDIA.desktop).toContain("prefers-reduced-motion: no-preference");
    expect(MEDIA.mobile).toContain("prefers-reduced-motion: no-preference");
  });
});
