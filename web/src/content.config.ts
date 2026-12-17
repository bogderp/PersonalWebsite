import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import {
  agentsSchema,
  archiveSchema,
  askAgentSchema,
  askSchema,
  buildLogSchema,
  eggSchema,
  experienceSchema,
  projectSchema,
  siteSchema,
  storySchema,
  workSchema,
} from "./content/schemas";
import { contentSetBase, contentSetDir } from "./lib/content-dir";
import { readPrivate, resolveSpoilers } from "./lib/spoiler-private";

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
const askAgent = defineCollection({
  loader: glob({ pattern: "ask-agent.yaml", base: dir }),
  schema: askAgentSchema,
});
const work = defineCollection({
  loader: glob({ pattern: "**/*.md", base: `${dir}/work` }),
  schema: workSchema,
});
// A set without build-log.yaml yields an empty collection: no /making-of page, no footer link.
// Ids in the yaml become words from spoilers.private.yaml here, so the committed file never holds them.
const buildLog = defineCollection({
  loader: {
    name: "build-log",
    load: async ({ store, parseData, watcher }) => {
      const file = `${contentSetDir()}/build-log.yaml`;
      store.clear();
      if (!existsSync(file)) return;
      const priv = readPrivate(contentSetDir());
      const data = resolveSpoilers(parse(readFileSync(file, "utf8")), priv);
      store.set({ id: "build-log", data: await parseData({ id: "build-log", data }), filePath: `${dir}/build-log.yaml` });
      watcher?.add(`${contentSetDir()}/spoilers.private.yaml`);
    },
  },
  schema: buildLogSchema,
});
const eggs = defineCollection({ loader: file(`${root}/eggs.yaml`), schema: eggSchema });

export const collections = { site, story, me, agents, experience, archive, projects, ask, askAgent, work, eggs, buildLog };
