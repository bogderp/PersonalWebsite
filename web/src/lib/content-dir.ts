import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = fileURLToPath(new URL("../../", import.meta.url));

/** Absolute path of the active content set, honouring CONTENT_DIR and CONTENT_SET. */
export function contentSetDir(): string {
  const set = process.env.CONTENT_SET ?? "example";
  if (set !== "example" && set !== "real") {
    throw new Error(`Unknown CONTENT_SET "${set}". Expected "example" or "real".`);
  }
  return resolve(webRoot, process.env.CONTENT_DIR ?? "../content", set);
}

/** The content set relative to the web root with "/" separators: Astro's loaders read a Windows "C:\" path as a URL scheme. */
export function contentSetBase(): string {
  return relative(webRoot, contentSetDir()).split(sep).join("/");
}
