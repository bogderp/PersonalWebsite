import { describe, expect, it } from "vitest";
import { askSchema } from "../../src/content/schemas";
import { sortAsk } from "../../src/lib/ask";

const q = (id: string, order?: number) => ({ id, data: { question: id, answer: id, order } });

describe("ask order", () => {
  it("sorts ascending by order, unordered last, ties by id", () => {
    const sorted = sortAsk([q("b"), q("z", 0), q("a"), q("m", 1)]);
    expect(sorted.map((e) => e.id)).toEqual(["z", "m", "a", "b"]);
  });

  it("does not mutate its input", () => {
    const input = [q("b", 1), q("a", 0)];
    sortAsk(input);
    expect(input.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("schema accepts a non-negative integer order and rejects others", () => {
    const base = { id: "q", question: "Q?", answer: "A." };
    expect(askSchema.safeParse({ ...base, order: 0 }).success).toBe(true);
    expect(askSchema.safeParse(base).success).toBe(true);
    expect(askSchema.safeParse({ ...base, order: -1 }).success).toBe(false);
    expect(askSchema.safeParse({ ...base, order: 1.5 }).success).toBe(false);
  });
});
