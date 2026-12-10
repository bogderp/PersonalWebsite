import { describe, expect, it } from "vitest";
import { connectorPath, connectorRange } from "../../src/lib/thread";

describe("connectorPath", () => {
  it("draws a straight drop when both ends sit on the rail", () =>
    expect(connectorPath({ x: 1420, y: 300 }, { x: 1420, y: 1500 }, 1420)).toBe("M1420,300 V1500"));

  it("routes through the rail with rounded corners", () => {
    const d = connectorPath({ x: 160, y: 900 }, { x: 160, y: 1600 }, 80);
    expect(d.startsWith("M160,900")).toBe(true);
    expect(d.endsWith("H160")).toBe(true);
    expect(d).toMatch(/,1600 H160$/);
    expect(d.match(/Q/g)).toHaveLength(2);
    // x values: M and Q end points, H targets, Q controls
    const xs = [...d.matchAll(/(?:M|H|Q)(-?[\d.]+)/g)].map((m) => Number(m[1]));
    const qEnds = [...d.matchAll(/Q-?[\d.]+,-?[\d.]+ (-?[\d.]+),/g)].map((m) => Number(m[1]));
    for (const x of [...xs, ...qEnds]) {
      expect(x).toBeGreaterThanOrEqual(80);
      expect(x).toBeLessThanOrEqual(160);
    }
    expect(d).toContain("V1592");
  });

  it("never rounds a corner past half its shorter leg", () =>
    expect(connectorPath({ x: 90, y: 0 }, { x: 90, y: 400 }, 80).startsWith("M90,0 H85 Q80,0 80,5")).toBe(true));
});

describe("connectorRange", () => {
  it("ranges a free connector from mid-viewport to mid-viewport", () =>
    expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: -Infinity, before: Infinity })).toEqual({
      start: 600,
      turn: 1600,
      end: 1800,
    }));
  it("waits for the previous pin to release", () =>
    expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: 900, before: Infinity }).start).toBe(900));
  it("finishes before the next pin starts", () =>
    expect(connectorRange({ fromY: 1000, toY: 2000, vh: 800, after: -Infinity, before: 1700 })).toEqual({
      start: 600,
      turn: 1600,
      end: 1700,
    }));

  const rand = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  it.each(Array.from({ length: 200 }, (_, i) => i))(
    "keeps after ≤ start < turn < end ≤ before when the gap is a fifth of the viewport or more (case %i)",
    (i) => {
      const r = rand(i + 1);
      const vh = 400 + r() * 800;
      const after = r() * 3000;
      const before = after + vh / 5 + r() * 2000;
      const fromY = r() * 5000;
      const toY = fromY + r() * 3000;
      const o = connectorRange({ fromY, toY, vh, after, before });
      expect(o.start).toBeGreaterThanOrEqual(after - 1e-9);
      expect(o.start).toBeLessThan(o.turn);
      expect(o.turn).toBeLessThan(o.end);
      expect(o.end).toBeLessThanOrEqual(before + 1e-9);
    },
  );
});
