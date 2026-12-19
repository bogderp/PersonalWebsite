import { z } from "astro/zod";
import { FORMATIONS, type FormationId } from "../particles/static";
import { contrast } from "../lib/story";
import { THEME } from "../lib/theme";
import { fieldsOf, splitSpans } from "../lib/inline-spoilers";

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be kebab-case");
// Kept as strings; coercing to Date would shift months across timezones.
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'expected "YYYY-MM"');
const text = z.string().min(1);

const contactSchema = z.object({ linkedin: z.url(), github: z.url() });

export const siteSchema = z.object({
  name: text,
  origin: text.optional(),
  role: text,
  location: text,
  tagline: text,
  about_short: text,
  about_long: text,
  contact: contactSchema,
  pillars: z.array(z.object({ id, title: text, body: text })),
  skills: z.array(z.object({ id, group: text, items: z.array(text) })),
  education: z.array(
    z.object({ id, school: text, degrees: z.array(text), graduated: month }),
  ),
  interests: z.array(text),
  languages: z.array(text),
  activities: z.array(z.object({ id, title: text, org: text, years: text })),
});

export const experienceSchema = z
  .object({
    id,
    company: text,
    title: text,
    start: month,
    end: month.nullable(),
    location: text,
    kind: z.enum(["role", "student"]).default("role"),
    summary: text.optional(),
  })
  .refine((r) => r.end === null || r.end >= r.start, {
    message: "end must not precede start",
    path: ["end"],
  });

export const archiveSchema = z.object({
  id,
  title: text,
  description: text,
  github: z.url().optional(),
  demo: z.url().optional(),
  award: text.optional(),
});

export const projectSchema = z.object({
  id,
  title: text,
  description: text,
  stack: z.array(text),
  url: z.url().optional(),
});

export const askSchema = z.object({ id, question: text, answer: text, order: z.number().int().min(0).optional() });

const outcomeCopy = z.strictObject({ line: text, note: text.optional() });

export const askAgentSchema = z.strictObject({
  status: z.strictObject({ available: text, visitor_limit: text, site_limit: text, unavailable: text }),
  outcomes: z.strictObject({
    conversation_limit: outcomeCopy,
    visitor_daily_limit: outcomeCopy,
    rate_slow_down: outcomeCopy,
    site_budget_exhausted: outcomeCopy,
    off_topic: outcomeCopy,
    rejected_input: outcomeCopy,
    agent_unavailable: outcomeCopy,
    bot_suspected: outcomeCopy,
    page_limit: outcomeCopy,
    page_budget_exhausted: outcomeCopy,
    page_invalid: outcomeCopy,
    page_expired: outcomeCopy,
  }),
  canned: z.strictObject({ bot_reply: text, off_topic_suggest: text }),
  terms: z.strictObject({
    version: z.number().int().min(1),
    title: text,
    lines: z.array(text).min(1),
    contact: text,
    start: text,
    stale: text,
  }),
  chat: z.strictObject({
    placeholder: text,
    thinking: text,
    send: text,
    new_conversation: text,
    retry: text,
    ask_again: text,
    contact_button: text,
    sources: text,
    working: text,
  }),
  contact: z.strictObject({ prefill_note: text, include_conversation: text, close: text }),
  page: z.strictObject({ label: text }),
});
export type AskAgent = z.infer<typeof askAgentSchema>;

export const workSchema = z.object({
  title: text,
  summary: text,
  order: z.number(),
  featured: z.boolean(),
  stack: z.array(text),
  visual: z.enum(["briefing", "pairing", "machine-state", "pipeline"]),
  visual_alt: text,
  result: text.optional(),
});

const stepSchema = z.object({ id, title: text, body: text });

export const agentsSchema = z.object({
  title: text,
  intro: text,
  guardrail: text,
  stages: z.array(stepSchema).length(6),
  practices: z.array(stepSchema).min(1),
  result: text.optional(),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");
const pair = z.tuple([hex, hex]);
const formationId = z.string().refine((v): v is FormationId => v in FORMATIONS, "unknown formation id");

const beatSchema = z
  .object({
    id,
    kicker: text,
    heading: text,
    // Timeline label for a screen that groups several beats; set it on the group's first beat.
    tick: text.optional(),
    body: text,
    formation: formationId,
    camera: id.optional(),
    focus: z.number().int().min(1).optional(),
    action: z.enum(["ask", "contact"]).optional(),
    more: z
      .object({ href: z.string().regex(/^(\/|#|https:\/\/)\S*$/, 'expected "/…", "#…" or "https://…"'), label: text })
      .optional(),
  })
  .superRefine((b, ctx) => {
    const def: { cameras?: readonly string[]; focus?: number } | undefined = FORMATIONS[b.formation as FormationId];
    if (!def) return;
    if (b.camera && !def.cameras?.includes(b.camera)) {
      ctx.addIssue({ code: "custom", path: ["camera"], message: `${b.formation} offers no camera "${b.camera}"` });
    }
    if (b.focus !== undefined && (def.focus === undefined || b.focus > def.focus)) {
      ctx.addIssue({ code: "custom", path: ["focus"], message: `${b.formation} has no focus ${b.focus}` });
    }
  });

const actSchema = z.object({
  id,
  title: text,
  years: text.optional(),
  colors: pair,
  /** Where the act's particle art sits beside its copy on wide screens. */
  art: z.enum(["right", "left", "above"]).default("right"),
  /** Formation the dots pass through on the way into this act (both scroll directions). */
  via: formationId.optional(),
  beats: z.array(beatSchema).min(1),
});

export const storySchema = z
  .object({ accent: id, acts: z.array(actSchema).min(1) })
  .superRefine((s, ctx) => {
    const seen = new Set<string>();
    s.acts.forEach((act, i) => {
      if (seen.has(act.id)) ctx.addIssue({ code: "custom", path: ["acts", i, "id"], message: `duplicate act id "${act.id}"` });
      seen.add(act.id);
      const beats = new Set<string>();
      act.beats.forEach((b, j) => {
        if (beats.has(b.id)) ctx.addIssue({ code: "custom", path: ["acts", i, "beats", j, "id"], message: `duplicate beat id "${b.id}"` });
        beats.add(b.id);
      });
      const [c1, c2] = act.colors;
      if (contrast(c1, THEME.ground) < 4.5) {
        ctx.addIssue({ code: "custom", path: ["acts", i, "colors", 0], message: "c1 needs 4.5:1 on the ground" });
      }
      if (contrast(c2, THEME.ground) < 3) {
        ctx.addIssue({ code: "custom", path: ["acts", i, "colors", 1], message: "c2 needs 3:1 on the ground" });
      }
    });
    if (!seen.has(s.accent)) ctx.addIssue({ code: "custom", path: ["accent"], message: `accent "${s.accent}" names no act` });
  });

const unique = <T extends { id: string }>(label: string) => (list: T[], ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  list.forEach((x, i) => {
    if (seen.has(x.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `duplicate ${label} id "${x.id}"` });
    seen.add(x.id);
  });
};

const hrefSchema = z.string().regex(/^(\/|https:\/\/)\S*$/, 'expected "/…" or "https://…"');

/** One chapter: a short title and body. `formation` names the diagram it wants; `egg` appends that egg's blurred passage. */
const recordSchema = z.object({
  id,
  title: text,
  body: text,
  formation: id.optional(),
  egg: id.optional(),
  receipts: z.array(z.object({ label: text, href: hrefSchema })).default([]),
});

export const buildLogSchema = z.object({
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected "YYYY-MM-DD"'),
  intro: text,
  figures: z
    .array(z.object({ id, label: text, value: z.number().int().min(0), unit: text.optional(), how: text }))
    .min(4)
    .max(10)
    .superRefine(unique("figure"))
    .default([]),
  stages: z.array(stepSchema).min(5).max(12).superRefine(unique("stage")),
  stories: z
    .array(z.object({ id, kind: z.enum(["pivot", "caught"]), title: text, before: text, after: text, outcome: text }))
    .min(1)
    .max(12)
    .superRefine(unique("story"))
    .default([]),
  /** The page shows these in place of `stories` once any exist. */
  records: z.array(recordSchema).max(20).superRefine(unique("record")).default([]),
  /** Visible write-ups of what the scene contains. */
  features: z.array(z.object({ id, title: text, body: text })).max(6).superRefine(unique("feature")).default([]),
  /**
   * Nothing about an egg is visible until the visitor confirms: ids are neutral and there is no riddle. `feat`
   * (what was built) and `body` (how to find it) stay out of the page and its scripts, feat first.
   */
  eggs: z.array(z.object({ id, feat: text.optional(), body: text })).max(12).superRefine(unique("egg")).default([]),
  /** Only the older layout shows it. */
  human: text.optional(),
  links: z.array(z.object({ label: text, href: hrefSchema })),
}).superRefine((log, ctx) => {
  for (const f of fieldsOf(log)) {
    try {
      splitSpans(f.text, f.where);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: (e as Error).message });
    }
  }
});

export const eggSchema = z.object({ id, name: text });

export type Site = z.infer<typeof siteSchema>;
export type Contact = z.infer<typeof contactSchema>;
export type Experience = z.infer<typeof experienceSchema>;
export type Work = z.infer<typeof workSchema>;
export type Story = z.infer<typeof storySchema>;
export type Act = Story["acts"][number];
export type Beat = Act["beats"][number];
export type BuildLog = z.infer<typeof buildLogSchema>;
export type Agents = z.infer<typeof agentsSchema>;
