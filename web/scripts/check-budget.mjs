import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { htmlRoutes, reachableChunks, scriptsInHtml } from "./budget-lib.mjs";

const BUDGET_KB = Number(process.env.BUDGET_KB ?? 90);
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const read = (p) => {
  try {
    return readFileSync(join(dist, p), "utf8");
  } catch {
    return undefined;
  }
};

const over = [];
for (const route of htmlRoutes(dist).sort()) {
  const html = read(route.endsWith("/") ? `${route}index.html` : route);
  const files = reachableChunks(scriptsInHtml(html), read);
  const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1],
  );
  let total = inline.reduce((n, code) => n + gzipSync(code).length, 0);
  for (const f of files) total += gzipSync(readFileSync(join(dist, f))).length;
  const kb = total / 1024;
  console.log(`${route}  ${kb.toFixed(1)} KB gzip`);
  if (kb > BUDGET_KB) over.push(`${route} ${kb.toFixed(1)} KB`);
}
if (over.length) {
  console.error(`Over the ${BUDGET_KB} KB budget: ${over.join(", ")}`);
  process.exit(1);
}
