// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pickSection, sectionsIn, stageRegion } from "../../src/scenes/making-of";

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

  it("uses data-mk-want when the markup sets it", () => {
    expect(html(`<main><p id="a" data-mk-want="ship"></p><p id="b" data-mk-want=""></p></main>`)).toEqual([["a", "ship"], ["b", null]]);
  });

  it("derives wants from diagram blocks, records inherit, other sections want none, whatever the order", () => {
    const got = html(`<header id="c" data-cold-open><div data-mk-art="fork"></div></header><main>
      <section id="r"><article id="r1" data-record></article>
        <div id="l" data-layer><div data-mk-art="ship"></div></div><article id="r2" data-record></article></section>
      <section id="p"></section></main>`);
    expect(got).toEqual([["c", "fork"], ["r1", "fork"], ["l", "ship"], ["r2", "ship"], ["p", null]]);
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
