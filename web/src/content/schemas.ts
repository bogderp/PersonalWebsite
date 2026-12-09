import { z } from "astro/zod";

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be kebab-case");
// Kept as strings; coercing to Date would shift months across timezones.
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'expected "YYYY-MM"');
const text = z.string().min(1);

const contactSchema = z.object({ email: z.email(), linkedin: z.url(), github: z.url() });
const nameplateSchema = z.object({ model: text, serial: text, rated: text, location: text });

export const siteSchema = z.object({
  name: text,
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
  nameplate: nameplateSchema,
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

export const eggSchema = z.object({ id, name: text });

export type Site = z.infer<typeof siteSchema>;
export type Nameplate = z.infer<typeof nameplateSchema>;
export type Contact = z.infer<typeof contactSchema>;
export type Experience = z.infer<typeof experienceSchema>;
export type Work = z.infer<typeof workSchema>;
export type Agents = z.infer<typeof agentsSchema>;
