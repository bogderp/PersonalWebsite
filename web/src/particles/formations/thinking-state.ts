// Structural subset of the chat events (the library can't import chat types); `page` is reserved for stage B.
export type ThinkingEvent = { type: string; [k: string]: unknown } & (
  | { type: "text" | "contact" | "outcome" | "done" | "page" }
  | { type: "source"; doc_id: string }
  | { type: "sources"; doc_ids: string[] }
);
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
