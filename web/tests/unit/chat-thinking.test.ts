import { describe, expect, it } from "vitest";
import { thinkingState, type ThinkingEvent } from "../../src/particles/formations/thinking-state";

const src = (id: string): ThinkingEvent => ({ type: "source", doc_id: id, title: id });
const text: ThinkingEvent = { type: "text", delta: "hi" };
const done: ThinkingEvent = { type: "done", message_id: "m", refusal: false };
const sources: ThinkingEvent = { type: "sources", doc_ids: ["a"] };
const page: ThinkingEvent = { type: "page" };

describe("thinkingState", () => {
  it("phase follows the event timeline: waiting -> dispatching on the first source -> assembling on the first text -> settled on done", () => {
    expect(thinkingState([]).phase).toBe("waiting");
    expect(thinkingState([src("a")]).phase).toBe("dispatching");
    expect(thinkingState([src("a"), src("b")]).phase).toBe("dispatching");
    expect(thinkingState([src("a"), text]).phase).toBe("assembling");
    expect(thinkingState([src("a"), text, done]).phase).toBe("settled");
  });

  it("cited collects source doc ids in arrival order without duplicates", () => {
    expect(thinkingState([src("b"), src("a"), src("b"), text, src("c")]).cited).toEqual(["b", "a", "c"]);
  });

  it("a page event moves a settled state back to assembling until done", () => {
    const ended = [src("a"), text, sources];
    expect(thinkingState(ended).phase).toBe("settled");
    expect(thinkingState([...ended, page]).phase).toBe("assembling");
    expect(thinkingState([...ended, page, done]).phase).toBe("settled");
  });

  it("no source event at all still reaches assembling on the first text", () => {
    expect(thinkingState([text]).phase).toBe("assembling");
    expect(thinkingState([text]).cited).toEqual([]);
  });

  it("an outcome ends the turn", () => {
    expect(thinkingState([src("a"), { type: "outcome", outcome: "agent_unavailable" }]).phase).toBe("settled");
  });
});
