// Usage: node build-security-headers.mjs <dist> <template> <out>
// Inline scripts are allowed by sha256 so the CSP needs no 'unsafe-inline' for scripts.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dist, template, out] = process.argv.slice(2);
if (!dist || !template || !out) throw new Error("usage: <dist> <template> <out>");

const htmlFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
  );

const hashes = new Set();
for (const f of htmlFiles(dist)) {
  for (const m of readFileSync(f, "utf8").matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    if (m[1].trim()) hashes.add(`'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  }
}
const src = readFileSync(template, "utf8");
if (!src.includes("__SCRIPT_HASHES__")) throw new Error("placeholder missing");
writeFileSync(out, src.replace("__SCRIPT_HASHES__", [...hashes].sort().join(" ")));
console.log(`csp: ${hashes.size} inline script hashes`);
