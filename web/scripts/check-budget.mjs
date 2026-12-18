import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  budgetRoutes,
  formationDataBytes,
  htmlRoutes,
  OPTIONAL_CHUNKS,
  parseBudget,
  routeBudget,
  perfLevel,
  reachableChunks,
  scriptsInHtml,
  staticChunks,
} from "./budget-lib.mjs";
import { scanDist } from "./contact-scan-lib.mjs";

let BUDGET_KB, INITIAL_KB, FORMATION_KB, level;
try {
  // An env override applies to every route; unset, each route uses its own ROUTE_BUDGETS entry.
  BUDGET_KB = parseBudget(process.env.BUDGET_KB, undefined);
  INITIAL_KB = parseBudget(process.env.INITIAL_KB, undefined);
  FORMATION_KB = parseBudget(process.env.FORMATION_KB, 150);
  level = perfLevel(process.env.PERF_GATES);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const read = (p) => {
  try {
    return readFileSync(join(dist, p), "utf8");
  } catch {
    return undefined;
  }
};

const gz = (code) => gzipSync(code).length;
const over = [];
for (const route of budgetRoutes(htmlRoutes(dist)).sort()) {
  const html = read(route.endsWith("/") ? `${route}index.html` : route);
  const entries = scriptsInHtml(html);
  const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1],
  );
  const inlineBytes = inline.reduce((n, code) => n + gz(code), 0);
  const bytes = (files) => files.reduce((n, f) => n + gz(readFileSync(join(dist, f))), 0);
  const initial = (inlineBytes + bytes(staticChunks(entries, read))) / 1024;
  const total = (inlineBytes + bytes(reachableChunks(entries, read, OPTIONAL_CHUNKS))) / 1024;
  console.log(`${route}  initial ${initial.toFixed(1)} KB, total ${total.toFixed(1)} KB gzip`);
  const b = routeBudget(route);
  const maxTotal = BUDGET_KB ?? b.total;
  const maxInitial = INITIAL_KB ?? b.initial;
  if (total > maxTotal) over.push(`${route} total ${total.toFixed(1)} KB > ${maxTotal} KB`);
  if (initial > maxInitial) over.push(`${route} initial ${initial.toFixed(1)} KB > ${maxInitial} KB`);
}
const formation = formationDataBytes(dist) / 1024;
console.log(`formation data ${formation.toFixed(1)} KB gzip`);
if (formation > FORMATION_KB)
  over.push(`formation data ${formation.toFixed(1)} KB > ${FORMATION_KB} KB`);
// Contact leaks fail regardless of PERF_GATES.
const leaks = scanDist(dist);
for (const { file, hit } of leaks) console.error(`error: contact detail "${hit}" in ${file}`);
if (leaks.length) process.exit(1);
for (const line of over) console.error(`${level === "error" ? "error" : "warn"}: ${line}`);
if (over.length && level === "error") process.exit(1);
