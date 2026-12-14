import { getEntry } from "astro:content";
import type { APIRoute } from "astro";
import { renderMarkdown } from "../../../lib/markdown";

// Egg write-ups (what it is, then how to find it) live here, not in the page, so the page HTML and its accessibility tree never carry a spoiler.
export async function getStaticPaths() {
  const log = (await getEntry("buildLog", "build-log"))?.data;
  return (log?.eggs ?? []).map((e) => ({ params: { id: e.id }, props: { html: renderMarkdown(e.feat ? `${e.feat.trim()}\n\n${e.body}` : e.body) } }));
}

export const GET: APIRoute = ({ props }) => Response.json({ html: props.html });
