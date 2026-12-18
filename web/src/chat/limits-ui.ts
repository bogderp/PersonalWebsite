import type { OutcomeBody } from "./types";

type OutcomeCopy = { outcomes: Record<string, { line: string; note?: string }> };

export type OutcomeView = {
  line: string;
  disableInput: boolean;
  offerContact: boolean;
  retryAfter?: number;
  note?: string;
};

// These end the visitor's questions until something outside the page changes.
const LOCKED = new Set(["conversation_limit", "visitor_daily_limit", "site_budget_exhausted"]);

export function outcomeView(o: OutcomeBody, copy: OutcomeCopy): OutcomeView {
  const entry = copy.outcomes[o.outcome] ?? copy.outcomes.agent_unavailable!;
  const view: OutcomeView = {
    line: entry.line,
    disableInput: LOCKED.has(o.outcome) || o.outcome === "rate_slow_down",
    offerContact: LOCKED.has(o.outcome),
  };
  if (entry.note) view.note = entry.note;
  if (o.outcome === "rate_slow_down" && o.retry_after !== undefined) view.retryAfter = o.retry_after;
  return view;
}
