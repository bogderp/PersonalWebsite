import { describe, expect, it } from "vitest";
import { placeOnPath } from "../../src/lib/path-point";

function stub(total: number) {
  const asked: number[] = [];
  const path = {
    getTotalLength: () => total,
    getPointAtLength: (l: number) => {
      asked.push(l);
      return { x: l, y: l * 2 };
    },
  } as unknown as SVGGeometryElement;
  return { path, asked };
}

describe("placeOnPath", () => {
  it("places a point at a fraction of a path", () => {
    const { path, asked } = stub(200);
    expect(placeOnPath(path, 0.25)).toEqual({ x: 50, y: 100 });
    expect(asked).toEqual([50]);
  });
  it("clamps the fraction to the path", () => {
    expect(placeOnPath(stub(100).path, 2)).toEqual({ x: 100, y: 200 });
    expect(placeOnPath(stub(100).path, -1)).toEqual({ x: 0, y: 0 });
  });
  it("never yields NaN on a zero-length path", () => {
    const p = placeOnPath(stub(0).path, 0.5);
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });
});
