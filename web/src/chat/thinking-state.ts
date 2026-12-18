import type { ChatEvent } from "./types";

// `page` is reserved for stage B and never reaches the client union yet.
export type ThinkingEvent = ChatEvent | { type: "page" };
export type ThinkingPhase = "waiting" | "dispatching" | "assembling" | "settled";
export type ThinkingState = { phase: ThinkingPhase; cited: string[] };

export function thinkingState(events: ThinkingEvent[]): ThinkingState {
  let phase: ThinkingPhase = "waiting";
  let ended = false;
  const cited: string[] = [];
  const cite = (id: string) => cited.includes(id) || cited.push(id);
  for (const e of events) {
    if (ended) break;
    switch (e.type) {
      case "source":
        cite(e.doc_id);
        if (phase === "waiting") phase = "dispatching";
        break;
      case "text":
        phase = "assembling";
        break;
      case "sources":
        e.doc_ids.forEach(cite);
        phase = "settled";
        break;
      case "page":
        phase = "assembling";
        break;
      case "done":
      case "outcome":
        phase = "settled";
        ended = true;
        break;
    }
  }
  return { phase, cited };
}
