import { fileURLToPath } from "node:url";
import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import {
  agentsSchema,
  archiveSchema,
  askSchema,
  eggSchema,
  experienceSchema,
  projectSchema,
  siteSchema,
  workSchema,
} from "./content/schemas";

const set = process.env.CONTENT_SET ?? "example";
if (set !== "example" && set !== "real") {
  throw new Error(`Unknown CONTENT_SET "${set}". Expected "example" or "real".`);
}

// CONTENT_DIR lets tests point at fixtures when the repo content/ is absent.
const webRoot = fileURLToPath(new URL("../", import.meta.url));
const root = fileURLToPath(new URL(process.env.CONTENT_DIR ?? "../content", `file://${webRoot}`));
const dir = `${root.replace(/\/$/, "")}/${set}`;

// glob (not file) so the single-object site.yaml gets the id "site" from its filename.
const site = defineCollection({
  loader: glob({ pattern: "site.yaml", base: dir }),
  schema: siteSchema,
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
const eggs = defineCollection({ loader: file(`${root}/eggs.yaml`), schema: eggSchema });

export const collections = { site, agents, experience, archive, projects, ask, work, eggs };
