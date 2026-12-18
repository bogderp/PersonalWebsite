// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dockHeight, dockOffset, dockRunway, pickSection, sectionsIn, stageRegion } from "../../src/scenes/making-of";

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
  it("sizes the phone region to the band above the safe-area inset", () => {
    const r = stageRegion(375, 800, 360, 360, 34);
    expect(r.y + r.h / 2).toBe(800 - 34 - 12);
    expect(r.y - r.h / 2).toBe(800 - band);
  });
});
