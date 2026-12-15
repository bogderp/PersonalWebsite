import { existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { readPrivate, resolveSpoilers } from "../../../src/lib/spoiler-private";

/** The set's build log as the build resolves it: private words filled in, or NOT_AVAILABLE when the private file is absent. */
export function loadBuildLog<T>(): T {
  const dir = `../../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
  const file = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
  if (!existsSync(file)) return {} as T;
  return resolveSpoilers(parse(readFileSync(file, "utf8")) as T, readPrivate(dirname(file)));
}
