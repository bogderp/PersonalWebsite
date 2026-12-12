import { describe, expect, it } from "vitest";
import { skyBuildings } from "../../src/particles/formations/sky-buildings";
import { mulberry } from "../../src/particles/rand";

// Two towers: short on the left half, tall on the right, as x,y,w triples.
const towers = () => {
  const out: number[] = [];
  for (let i = 0; i < 400; i++) {
    const x = -1 + (i / 400) * 2;
    const h = x < 0 ? 0.2 : 0.6;
    for (const f of [0, 0.5, 1]) out.push(Math.round(x * 32767), Math.round(h * f * 32767), 0);
  }
  return new Int16Array(out);
};

describe("skyBuildings", () => {
  it("splits the skyline where its top steps and keeps each building's top", () => {
    const s = skyBuildings(towers(), mulberry(1));
    expect(s.count).toBe(2);
    expect(s.of(-0.5)).not.toBe(s.of(0.5));
    expect(s.top[s.of(-0.5)]).toBeCloseTo(0.2, 2);
    expect(s.top[s.of(0.5)]).toBeCloseTo(0.6, 2);
  });
  it("merges many towers into contiguous chunks of similar width", () => {
    const out: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const x = -1 + (i / 2000) * 2;
      const h = 0.2 + 0.3 * (Math.floor((x + 1) * 40) % 2);
      for (const f of [0, 0.5, 1]) out.push(Math.round(x * 32767), Math.round(h * f * 32767), 0);
    }
    const sky = new Int16Array(out);
    expect(skyBuildings(sky, mulberry(3)).count).toBeGreaterThan(60);
    const s = skyBuildings(sky, mulberry(3), 12);
    expect(s.count).toBeGreaterThanOrEqual(10);
    expect(s.count).toBeLessThanOrEqual(12);
    const ids = Array.from({ length: 200 }, (_, i) => s.of(-1 + (i / 200) * 2));
    expect(ids.every((v, i) => i === 0 || v === ids[i - 1] || v === ids[i - 1]! + 1)).toBe(true);
  });
  it("gives every building a distinct draw order in 0..1", () => {
    const s = skyBuildings(towers(), mulberry(2));
    expect([...s.order].sort()).toEqual([0, 1]);
  });
});
