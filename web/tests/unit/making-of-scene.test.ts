// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { blockWant, dockGap, dockHeight, dockOffset, dockRunway, pickSection, rotYX, scrollPose, sectionsIn, stageRegion } from "../../src/scenes/making-of";

const LINE = 400;
const BAND = 50;
// Section bottoms for a scroll offset: four sections 1000 px tall.
const bottoms = (y: number) => [1000, 2000, 3000, 4000].map((b) => b - y);

describe("pickSection", () => {
  it("hands over once the previous section's bottom clears the line by the band", () => {
    expect(pickSection(bottoms(620), 0, LINE, BAND)).toBe(0);
    expect(pickSection(bottoms(660), 0, LINE, BAND)).toBe(1);
  });

  it("does not flip back on a small scroll up near the boundary", () => {
    expect(pickSection(bottoms(570), 1, LINE, BAND)).toBe(1);
    expect(pickSection(bottoms(500), 1, LINE, BAND)).toBe(0);
  });

  it("jumps straight to the section under the line on a fast scroll", () => {
    expect(pickSection(bottoms(2800), 0, LINE, BAND)).toBe(3);
  });

  it("gives a gap between sections to the one that follows", () => {
    expect(pickSection([300, 900], -1, LINE, 0)).toBe(1);
  });

  it("keeps the last section past the end of the page", () => {
    expect(pickSection([100, 200], -1, LINE, 0)).toBe(1);
  });
});

describe("sectionsIn", () => {
  const html = (body: string) => {
    document.body.innerHTML = body;
    return sectionsIn(document).map((s) => [s.el.id, s.want]);
  };

  it("reads data-formation in page order, whatever the order, and maps formation ids to their diagram", () => {
    const got = html(`<main><header id="c" data-cold-open data-formation="fork"></header>
      <section><div data-records><div id="a" data-formation="ship"></div><div id="b" data-formation="dot-budget"></div>
        <div id="c2"></div></div></section>
      <section><div id="p" data-formation="fleet"></div></section><section id="l"></section></main>`);
    expect(got).toEqual([["c", "fork"], ["a", "ship"], ["b", "budget"], ["c2", "budget"], ["p", "fleet"], ["l", null]]);
  });

  it("lets an unknown formation fall back to the field", () => {
    expect(html(`<main><section id="x" data-formation="nope"></section></main>`)).toEqual([["x", null]]);
  });
});

describe("stageRegion", () => {
  it("puts the model in the column right of the copy on wide screens", () => {
    const r = stageRegion(1440, 900, 655, 1392);
    expect(r.low).toBe(false);
    expect(r.x - r.w / 2).toBe(703);
    expect(r.x + r.w / 2).toBe(1392);
  });

  it("uses the home page's phone region when no column is free", () => {
    expect(stageRegion(375, 812, 360, 360)).toMatchObject({ x: 187.5, w: 331, low: true });
    expect(stageRegion(1100, 800, 900, 1060).low).toBe(true);
  });
});

describe("dock", () => {
  // 800 px viewport, 320 px band, 72 px fade: the last copy must reach y = 408 before the dock moves.
  const vh = 800;
  const band = dockHeight(vh);
  it("stays put until the last copy has cleared the fade, then rides the scroll 1:1", () => {
    expect(band).toBe(320);
    expect(dockOffset(0, 5000, vh, band)).toBe(0);
    expect(dockOffset(5000 - 408, 5000, vh, band)).toBe(0);
    expect(dockOffset(5000 - 408 + 50, 5000, vh, band)).toBe(50);
    expect(dockOffset(5000 - 408 + 51, 5000, vh, band) - dockOffset(5000 - 408 + 50, 5000, vh, band)).toBe(1);
  });
  it("leaves a runway that reaches the full release at the bottom of the page", () => {
    const end = 5000;
    const maxScroll = end + dockRunway(band) - vh;
    expect(dockOffset(maxScroll, end, vh, band)).toBe(band * 0.6);
  });
  it("moves the pose on any scroll, by the scroll alone", () => {
    for (const y of [0, 150, 700, 3000]) {
      const a = scrollPose(y);
      const b = scrollPose(y + 150);
      expect(Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch) + Math.abs(a.zoom - b.zoom)).toBeGreaterThan(0.05);
      expect(scrollPose(y)).toEqual(a);
    }
  });
  it("keeps the pose small enough to stay in the band", () => {
    for (let y = 0; y < 5000; y += 37) {
      const p = scrollPose(y);
      expect(Math.abs(p.yaw)).toBeLessThanOrEqual(0.9);
      expect(p.zoom).toBeLessThanOrEqual(1.105);
    }
  });
  it("builds a rotation: identity at zero, orthonormal otherwise", () => {
    [...rotYX(0, 0, new Float32Array(9))].forEach((v, i) => expect(v).toBeCloseTo(i % 4 === 0 ? 1 : 0, 6));
    const r = rotYX(0.4, -0.2, new Float32Array(9));
    for (const c of [0, 3, 6]) expect(Math.hypot(r[c]!, r[c + 1]!, r[c + 2]!)).toBeCloseTo(1, 5);
    expect(r[0]! * r[3]! + r[1]! * r[4]! + r[2]! * r[5]!).toBeCloseTo(0, 5);
  });
  it("maps each block to the diagram that fits it, and keeps the record's own otherwise", () => {
    expect(blockWant("engine-library", 3, "fork")).toBe("city");
    expect(blockWant("deploy", 3, "ship")).toBe("fork");
    expect(blockWant("crisp-dots", 2, "budget")).toBe("budget");
    expect(blockWant("the-fleet", 9, "fleet")).toBe("fleet");
    expect(blockWant(undefined, 1, null)).toBeNull();
  });
  it("gaps the page by the band and fade so what follows scrolls in under the released model", () => {
    expect(dockGap(320)).toBe(392);
  });
  it("sizes the phone region to the band above the safe-area inset", () => {
    const r = stageRegion(375, 800, 360, 360, 34);
    expect(r.y + r.h / 2).toBe(800 - 34 - 12);
    expect(r.y - r.h / 2).toBe(800 - band);
  });
});
