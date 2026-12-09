import { z } from "astro/zod";

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be kebab-case");
// Kept as strings; coercing to Date would shift months across timezones.
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'expected "YYYY-MM"');
const text = z.string().min(1);

export const siteSchema = z.object({
  name: text,
  role: text,
  location: text,
  tagline: text,
  about_short: text,
  about_long: text,
  contact: z.object({ email: z.email(), linkedin: z.url(), github: z.url() }),
  pillars: z.array(z.object({ id, title: text, body: text })),
  skills: z.array(z.object({ id, group: text, items: z.array(text) })),
  education: z.array(
    z.object({ id, school: text, degrees: z.array(text), graduated: month }),
  ),
  interests: z.array(text),
  languages: z.array(text),
});

export const experienceSchema = z
  .object({
    id,
    company: text,
    title: text,
    start: month,
    end: month.nullable(),
    location: text,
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

export const askSchema = z.object({ id, question: text, answer: text });

export const workSchema = z.object({
  title: text,
  summary: text,
  order: z.number(),
  featured: z.boolean(),
  stack: z.array(text),
});

export const eggSchema = z.object({ id, name: text });
