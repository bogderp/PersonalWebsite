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
  it("gives every building a distinct draw order in 0..1", () => {
    const s = skyBuildings(towers(), mulberry(2));
    expect([...s.order].sort()).toEqual([0, 1]);
  });
});
