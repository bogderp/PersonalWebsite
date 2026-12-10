import { fileURLToPath } from "node:url";

/** Absolute path of the active content set, honouring CONTENT_DIR and CONTENT_SET. */
export function contentSetDir(): string {
  const set = process.env.CONTENT_SET ?? "example";
  if (set !== "example" && set !== "real") {
    throw new Error(`Unknown CONTENT_SET "${set}". Expected "example" or "real".`);
  }
  const webRoot = fileURLToPath(new URL("../../", import.meta.url));
  const root = fileURLToPath(new URL(process.env.CONTENT_DIR ?? "../content", `file://${webRoot}`));
  return `${root.replace(/\/$/, "")}/${set}`;
}
