import { describe, expect, it } from "vitest";
import { typeDuration } from "../../src/particles/typein";

describe("typeDuration", () => {
  it("stays quick: between 0.6 s and 1.2 s whatever the copy length", () => {
    expect(typeDuration(10)).toBe(0.6);
    expect(typeDuration(320)).toBe(1);
    expect(typeDuration(5000)).toBe(1.2);
  });
});
