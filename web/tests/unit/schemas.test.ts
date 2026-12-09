import { describe, expect, it } from "vitest";
import {
  archiveSchema,
  askSchema,
  eggSchema,
  experienceSchema,
  projectSchema,
  siteSchema,
  workSchema,
} from "../../src/content/schemas";

const validSite = {
  name: "Bogdan Pozderca",
  role: "Senior software engineer",
  location: "Chicago",
  tagline: "Builds dependable software for small teams.",
  about_short: "Short bio.",
  about_long: "Longer bio with **markdown**.",
  contact: {
    email: "hello@example.com",
    linkedin: "https://www.linkedin.com/in/example",
    github: "https://github.com/example",
  },
  pillars: [{ id: "reliability", title: "Reliability", body: "Systems that stay up." }],
  skills: [{ id: "languages", group: "Languages", items: ["TypeScript", "Python"] }],
  education: [
    { id: "state-university", school: "State University", degrees: ["BSc"], graduated: "2012-05" },
  ],
  interests: ["Cycling"],
  languages: ["English"],
};

const validRole = {
  id: "senior-engineer",
  company: "Acme Industries",
  title: "Senior engineer",
  start: "2019-01",
  end: "2021-06",
  location: "Chicago",
};

const validArchive = { id: "old-project", title: "Old project", description: "An early build." };

describe("schemas", () => {
  it("accepts a complete site entry", () =>
    expect(siteSchema.safeParse(validSite).success).toBe(true));

  it("rejects a site entry without a tagline", () => {
    const { tagline, ...rest } = validSite;
    const r = siteSchema.safeParse(rest);
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]?.path).toEqual(["tagline"]);
  });

  it("rejects an experience row whose end precedes its start", () =>
    expect(
      experienceSchema.safeParse({ ...validRole, start: "2020-06", end: "2019-05" }).success,
    ).toBe(false));

  it("accepts an experience row with a null end", () =>
    expect(experienceSchema.safeParse({ ...validRole, end: null }).success).toBe(true));

  it("rejects an id that is not kebab-case", () =>
    expect(archiveSchema.safeParse({ ...validArchive, id: "Not Kebab" }).success).toBe(false));

  it("rejects a month that is not YYYY-MM", () =>
    expect(experienceSchema.safeParse({ ...validRole, start: "2019-13" }).success).toBe(false));

  it("accepts a project, question, egg and work entry", () => {
    expect(
      projectSchema.safeParse({ id: "p", title: "P", description: "D", stack: ["Go"] }).success,
    ).toBe(true);
    expect(askSchema.safeParse({ id: "q", question: "Q?", answer: "A." }).success).toBe(true);
    expect(eggSchema.safeParse({ id: "konami", name: "Konami" }).success).toBe(true);
    expect(
      workSchema.safeParse({ title: "T", summary: "S", order: 1, featured: true, stack: [] })
        .success,
    ).toBe(true);
  });
});
