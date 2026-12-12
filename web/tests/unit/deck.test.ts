import { describe, expect, it } from "vitest";
import { pairAt, screensOf } from "../../src/particles/deck";

// Beats 0, deck {1,2,3}, 4; each screen 1000px tall, vh 1000.
const screens = screensOf(5, [{ first: 1, n: 3 }]);
const tops = [0, 1000, 2000];
const at = (y: number, pos: number) => pairAt(y, screens, tops, 1000, () => pos);

describe("deck screens", () => {
  it("gives a deck one screen and every other beat its own", () => {
    expect(screens).toEqual([
      { first: 0, n: 1, deck: -1 },
      { first: 1, n: 3, deck: 0 },
      { first: 4, n: 1, deck: -1 },
    ]);
  });

  it("pairs the two cards a swipe sits between while the deck rests", () => {
    expect(at(1000, 0.25)).toEqual({ a: 1, b: 2, t: 0.25 });
    expect(at(1000, 1.5)).toEqual({ a: 2, b: 3, t: 0.5 });
  });

  it("scrolls into and out of the deck through its current card", () => {
    expect(at(1000, 2)).toEqual({ a: 3, b: 4, t: 0 });
    expect(at(500, 2)).toMatchObject({ a: 0, b: 3 });
    expect(at(1500, 1)).toMatchObject({ a: 2, b: 4 });
  });

  it("treats a card a hair off its snap point as landed", () => {
    expect(at(1000, 0.999)).toEqual({ a: 2, b: 4, t: 0 });
  });

  it("counts a scroll a fraction of a pixel short of the deck as on it", () => {
    expect(at(999.7, 0.5)).toEqual({ a: 1, b: 2, t: 0.5 });
  });
});
