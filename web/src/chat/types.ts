export type OutcomeBody = { outcome: string; retry_after?: number; field?: string };

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "source"; doc_id: string; title: string }
  | { type: "sources"; doc_ids: string[] }
  | { type: "contact"; reason: "hire" | "collaborate" | "unanswered" | "direct" }
  | ({ type: "outcome" } & OutcomeBody)
  | { type: "done"; message_id: string; refusal: boolean };

export type ChatStatus = {
  state: "available" | "visitor_limit" | "site_limit" | "unavailable";
  limits: { msg_max_chars: number; turns_per_conv: number; convs_per_visitor_day: number };
};

export type SendMeta = { website: string; elapsed: number | null };

export type Challenge = { challenge_id: string; nonce: string; bits: number; expires_in: number };

export class ChatOutcomeError extends Error {
  constructor(readonly body: OutcomeBody) {
    super(body.outcome);
  }
}
