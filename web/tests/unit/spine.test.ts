import { describe, expect, it } from "vitest";
import { lengthAt, spinePath, spinePoints } from "../../src/lib/spine";

const acts = [
  { x: 40, top: 0, node: 300 },
  { x: 40, top: 900, node: 1200 },
  { x: 700, top: 1800, node: 2100 },
];

describe("story spine", () => {
  it("runs sideways inside an act whose copy changed side, above its node", () => {
    const pts = spinePoints(acts);
    const jog = pts.filter((p, i) => i > 0 && p.y === pts[i - 1]!.y);
    expect(jog).toHaveLength(1);
    expect(jog[0]!.y).toBeGreaterThan(1800);
    expect(jog[0]!.y).toBeLessThan(2100);
    expect(pts.at(-1)).toEqual({ x: 700, y: 2100 });
  });

  it("rounds the jog's corners", () => {
    expect(spinePath(spinePoints(acts)).match(/Q/g)).toHaveLength(2);
  });

  it("fills the whole sideways run once the reader passes it", () => {
    const pts = spinePoints(acts);
    const jogY = pts.find((p, i) => i > 0 && p.y === pts[i - 1]!.y)!.y;
    expect(lengthAt(pts, jogY + 1) - lengthAt(pts, jogY - 1)).toBeGreaterThan(660);
  });
});
