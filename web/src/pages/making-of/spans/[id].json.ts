import { getEntry } from "astro:content";
import type { APIRoute } from "astro";
import { collectSpans } from "../../../lib/inline-spoilers";

// Marked words live only in these files, fetched on a confirm, so no page, script or tree carries them.
export async function getStaticPaths() {
  const log = (await getEntry("buildLog", "build-log"))?.data;
  return (log ? collectSpans(log) : []).map((s) => ({ params: { id: s.id }, props: { html: s.html } }));
}

export const GET: APIRoute = ({ props }) => Response.json({ html: props.html });
