import { describe, expect, it } from "vitest";
import { cellAt, cellPivots, gridPoint, stepCells } from "../../src/particles/cells";
import { dragStep, type DragState } from "../../src/particles/input";
import { TRIO_LAYOUTS } from "../../src/particles/formations/trio-layout";

const rest = (): DragState => ({ yaw: 0, yawVel: 0, pitch: 0, pitchVel: 0 });
const three = () => [rest(), rest(), rest()];
const PULL = { dx: 40, dy: 10, held: true, idle: 0.3, swing: false };

describe("cellPivots", () => {
  it("lists the duo's top-right then bottom-left model", () => expect(cellPivots(2)).toEqual([[4, 2.25], [-4, -2.25]]));
  it("lists the row trio left to right", () => expect(cellPivots(3).map((p) => p[0])).toEqual([-16 / 3, 0, 16 / 3]));
  it("follows the trio variant slots", () => expect(cellPivots(5)).toEqual(TRIO_LAYOUTS.stairs.map((s) => [s.x, s.y])));
  it("ignores the focus digit", () => expect(cellPivots(25)).toEqual(cellPivots(5)));
  it("has no cells for one model", () => expect(cellPivots(0)).toEqual([]));
});

describe("cellAt", () => {
  it("picks the duo model under the pointer", () => {
    expect(cellAt(4.5, 2, cellPivots(2))).toBe(0);
    expect(cellAt(-3, -2, cellPivots(2))).toBe(1);
  });
  it("picks the row trio column", () => {
    expect(cellAt(-6, 2, cellPivots(3))).toBe(0);
    expect(cellAt(0.4, 1, cellPivots(3))).toBe(1);
    expect(cellAt(6, 3, cellPivots(3))).toBe(2);
  });
  it("picks the stairs slot nearest the pointer", () => {
    const s = TRIO_LAYOUTS.stairs;
    s.forEach((p, i) => expect(cellAt(p.x + 0.3, p.y - 0.2, cellPivots(5))).toBe(i));
  });
  it("is -1 for one model", () => expect(cellAt(0, 0, [])).toBe(-1));
});

describe("gridPoint", () => {
  it("maps a screen pixel back to grid units", () => {
    // 1000 x 500 canvas, 0.01 world per px, grid centred at world (1, 0) at 0.5 world per unit.
    const [gx, gy] = gridPoint(700, 150, 1000, 500, 0.01, 1, 0, 0.5);
    expect(gx).toBeCloseTo(2);
    expect(gy).toBeCloseTo(2);
  });
});

describe("stepCells", () => {
  it("turns only the grabbed model", () => {
    for (const k of [0, 1, 2]) {
      const out = stepCells(three(), k, PULL, 1 / 60);
      out.forEach((s, c) => (c === k ? expect(s.yaw).not.toBe(0) : expect(s).toEqual(rest())));
    }
  });
  it("lets the others coast on their own inertia", () => {
    const cells = [rest(), { ...rest(), yawVel: 2 }, rest()];
    const out = stepCells(cells, 0, PULL, 1 / 60);
    expect(out[1]).toEqual(dragStep(cells[1]!, { ...PULL, dx: 0, dy: 0, held: false }, 1 / 60));
    expect(out[2]).toEqual(rest());
  });
  it("feeds no model when nothing is grabbed", () => {
    expect(stepCells(three(), -1, PULL, 1 / 60)).toEqual(three());
  });
});
