import { describe, expect, it } from "vitest";
import { placeholder } from "../../src/particles/formations/placeholder";
import { mulberry } from "../../src/particles/rand";
import { MODE, Writer } from "../../src/particles/writer";
import { expectWellFormed } from "./helpers/formation";

describe("writer", () => {
  it("mulberry is deterministic per seed", () => {
    const seq = (r: () => number) => Array.from({ length: 4 }, r);
    expect(seq(mulberry(5))).toEqual(seq(mulberry(5)));
    expect(seq(mulberry(5))).not.toEqual(seq(mulberry(6)));
  });
  it("packs hue and brightness like the spike", () => {
    const w = new Writer(1);
    w.put(1, 2, 3, 0.25, 1, MODE.FLOW, 0.5, 4, 5, 6);
    expect(Array.from(w.pos)).toEqual([1, 2, 3, 15.25]);
    expect(Array.from(w.aux)).toEqual([4, 5, 6, 1.5]);
  });
  it("numbers the modes 0 to 22 (peer copies follow at 23 and 24), SIGNAL and BIKE clear of them at 30 and 31", () => {
    expect(Object.values(MODE)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 30, 31]);
    expect([MODE.TRAVEL, MODE.SPRAY]).toEqual([7, 12]);
  });
  it("placeholder is well formed", () => expectWellFormed(placeholder, 4096));
});
