import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { askAgentSchema, type AskAgent } from "../../src/content/schemas";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const OUTCOMES = [
  "conversation_limit",
  "visitor_daily_limit",
  "rate_slow_down",
  "site_budget_exhausted",
  "off_topic",
  "rejected_input",
  "agent_unavailable",
  "bot_suspected",
  "page_limit",
  "page_budget_exhausted",
  "page_invalid",
  "page_expired",
];
const KNOWN = ["turns_per_conv", "convs_per_visitor_day"];
const SITE_LIMIT =
  "Fully booked. The agent hit its conversation limit for today, which I'm taking as a compliment. Reach out and I'll answer myself.";

const sets = ["example", "real"].filter((s) => existsSync(`${repo}content/${s}/ask-agent.yaml`));
const load = (set: string) => parse(readFileSync(`${repo}content/${set}/ask-agent.yaml`, "utf8"));
const parsed = (set: string): AskAgent => askAgentSchema.parse(load(set));

describe("ask agent copy", () => {
  it("the example set has the file", () => expect(sets).toContain("example"));

  describe.each(sets)("%s set", (set) => {
    it("parses and covers every outcome with a line", () => {
      const p = parsed(set);
      expect(Object.keys(p.outcomes).sort()).toEqual([...OUTCOMES].sort());
      for (const o of OUTCOMES) expect((p.outcomes as Record<string, { line: string }>)[o]?.line.length).toBeGreaterThan(0);
    });

    it("site_limit is candidate (b)", () => expect(parsed(set).status.site_limit).toBe(SITE_LIMIT));

    it("status and outcome lines have no exclamation marks", () => {
      const p = parsed(set);
      const lines = [...Object.values(p.status), ...Object.values(p.outcomes).flatMap((o) => [o.line, o.note ?? ""])];
      for (const l of lines) expect(l).not.toContain("!");
    });

    it("terms has a version, a title, non-empty lines, and contact, start and stale labels; chat has no label key", () => {
      const p = parsed(set);
      expect(Number.isInteger(p.terms.version)).toBe(true);
      expect(p.terms.title).toBe("Before you ask");
      expect(p.terms.lines).toHaveLength(4);
      for (const k of ["contact", "start", "stale"] as const) expect(p.terms[k].length).toBeGreaterThan(0);
      expect(Object.keys(load(set).chat)).not.toContain("label");
      expect(Object.keys(load(set).chat)).not.toContain("privacy_line");
    });

    it("every {placeholder} in terms.lines is a known limit", () => {
      for (const line of parsed(set).terms.lines)
        for (const m of line.matchAll(/\{(\w+)\}/g)) expect(KNOWN).toContain(m[1]);
    });

    it("terms.lines contain no digit, so numbers cannot be typed into copy", () => {
      for (const line of parsed(set).terms.lines) expect(line).not.toMatch(/\d/);
    });

    it("terms lines are the owner's copy", () => {
      const l = parsed(set).terms.lines;
      expect(l[0]).toBe("You're talking to an AI agent. It answers from my own notes about my work and can get things wrong.");
      expect(l[1]).toBe("Please don't share anything private. Your questions are saved and used to improve responses.");
      expect(l[2]).toBe("Limits: {turns_per_conv} questions per conversation, {convs_per_visitor_day} conversations a day.");
      expect(l[3]).toBe("It only talks about my work. For anything else, reach out to me directly.");
    });

    it("page.label is the fixed stage B label", () =>
      expect(parsed(set).page.label).toBe(
        "Generated for your question, from public notes about Bogdan. Not written by him.",
      ));
  });
});
