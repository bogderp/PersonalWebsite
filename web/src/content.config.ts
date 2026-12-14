import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import {
  agentsSchema,
  archiveSchema,
  askSchema,
  buildLogSchema,
  eggSchema,
  experienceSchema,
  projectSchema,
  siteSchema,
  storySchema,
  workSchema,
} from "./content/schemas";
import { contentSetBase } from "./lib/content-dir";

const dir = contentSetBase();
// eggs.yaml sits beside the sets.
const root = dir.replace(/\/[^/]+$/, "");

// glob (not file) so the single-object site.yaml gets the id "site" from its filename.
const site = defineCollection({
  loader: glob({ pattern: "site.yaml", base: dir }),
  schema: siteSchema,
});
// A set without story.yaml yields an empty collection so `real` keeps building until it has one.
const story = defineCollection({
  loader: glob({ pattern: "story.yaml", base: dir }),
  schema: storySchema,
});
// Personal sections that left the story; a set without me.yaml has no /me page.
const me = defineCollection({
  loader: glob({ pattern: "me.yaml", base: dir }),
  schema: storySchema,
});
const agents = defineCollection({
  loader: glob({ pattern: "agents.yaml", base: dir }),
  schema: agentsSchema,
});
const experience = defineCollection({
  loader: file(`${dir}/experience.yaml`),
  schema: experienceSchema,
});
const archive = defineCollection({ loader: file(`${dir}/archive.yaml`), schema: archiveSchema });
const projects = defineCollection({ loader: file(`${dir}/projects.yaml`), schema: projectSchema });
const ask = defineCollection({ loader: file(`${dir}/ask.yaml`), schema: askSchema });
const work = defineCollection({
  loader: glob({ pattern: "**/*.md", base: `${dir}/work` }),
  schema: workSchema,
});
// A set without build-log.yaml yields an empty collection: no /making-of page, no footer link.
const buildLog = defineCollection({
  loader: glob({ pattern: "build-log.yaml", base: dir }),
  schema: buildLogSchema,
});
const eggs = defineCollection({ loader: file(`${root}/eggs.yaml`), schema: eggSchema });

export const collections = { site, story, me, agents, experience, archive, projects, ask, work, eggs, buildLog };
