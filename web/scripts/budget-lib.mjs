import { readdirSync } from "node:fs";
import { join, posix } from "node:path";

// Phase 3's lazy egg and ask chunks match here and stay out of the per-route budget.
export const LAZY_EXCLUDE = [];

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`))?.[1];

export function scriptsInHtml(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const src = tag.startsWith("<script")
      ? attr(tag, "src")
      : attr(tag, "rel") === "modulepreload"
        ? attr(tag, "href")
        : undefined;
    if (src) out.push(src.split("?")[0]);
  }
  return [...new Set(out)];
}

// Follows static and dynamic imports; an on-demand chunk still ships in the build.
export function reachableChunks(entries, read) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const path = queue.pop();
    if (seen.has(path) || LAZY_EXCLUDE.some((re) => re.test(path))) continue;
    seen.add(path);
    const code = read(path) ?? "";
    for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+\.js)["']/g))
      queue.push(m[1].startsWith("/") ? m[1] : posix.join(posix.dirname(path), m[1]));
  }
  return [...seen];
}

export function htmlRoutes(dist) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name), `${rel}${e.name}/`);
      else if (e.name === "index.html") out.push(rel === "" ? "/" : `/${rel}`);
      else if (e.name.endsWith(".html")) out.push(`/${rel}${e.name}`);
    }
  };
  walk(dist, "");
  return out;
}
