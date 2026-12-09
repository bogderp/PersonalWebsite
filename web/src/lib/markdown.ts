import { Marked } from "marked";

// Build time only; the site ships no markdown parser to the browser.
const md = new Marked({ gfm: true, async: false });

export function renderMarkdown(src: string): string {
  return md.parse(src) as string;
}
