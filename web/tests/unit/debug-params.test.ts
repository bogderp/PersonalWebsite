import { describe, expect, it } from "vitest";
import { clashes, queryOf, stack } from "../../src/particles/debug-params";

const q = (s: string) => new URLSearchParams(s);

describe("debug params stacking", () => {
  it("stacks independent flags without side effects", () => {
    const r = stack(q("debug&intro=draw&dots=320"), "morph", "scan");
    expect(queryOf(r.next)).toBe("debug&intro=draw&dots=320&morph=scan");
    expect(r.side).toEqual([]);
  });

  it("picking a fly-by opener turns pilot and its start pose off", () => {
    const r = stack(q("debug&pilot&cam=1,2,3,4,5"), "fly", "willis");
    expect(queryOf(r.next)).toBe("debug&fly=willis");
    expect(r.side.map((s) => [s.key, s.on])).toEqual([["pilot", false], ["cam", false]]);
  });

  it("turning pilot on drops the fly-by opener; off drops the start pose", () => {
    expect(queryOf(stack(q("debug&fly=adler"), "pilot", "").next)).toBe("debug&pilot");
    expect(queryOf(stack(q("debug&pilot&cam=1,2,3,4,5"), "pilot", null).next)).toBe("debug");
  });

  it("a pilot start pose turns pilot on", () => {
    const r = stack(q("debug&fly=adler"), "cam", "1,2,3,4,5");
    expect(queryOf(r.next)).toBe("debug&cam=1%2C2%2C3%2C4%2C5&pilot");
    expect(r.side.map((s) => [s.key, s.on])).toEqual([["fly", false], ["pilot", true]]);
  });

  it("debug off also ends pilot, which would keep the panel on", () => {
    expect(queryOf(stack(q("debug&pilot&intro=rain"), "debug", null).next)).toBe("intro=rain");
  });

  it("reports clashes typed into the URL", () => {
    expect(clashes(q("fly=adler&pilot")).map((c) => c.key)).toEqual(["fly"]);
    expect(clashes(q("cam=1,2,3,4,5")).map((c) => c.key)).toEqual(["cam"]);
    expect(clashes(q("debug&intro=draw&morph=print&skyline=packed&dots=192&fly=art"))).toEqual([]);
  });
});
