import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

// A "TLD" that is really a file extension (icon@2x.png) is an asset name, not an address.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,})/g;
const ASSET_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "woff", "woff2", "css", "js", "mjs", "map",
]);
const SCANNED = new Set([".html", ".js", ".mjs", ".json", ".xml", ".txt", ".webmanifest"]);

export function findContactLeaks(text) {
  const hits = [];
  if (/mailto:/i.test(text)) hits.push("mailto:");
  for (const m of text.matchAll(EMAIL)) if (!ASSET_EXT.has(m[1].toLowerCase())) hits.push(m[0]);
  return hits;
}

export function scanDist(dist) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (SCANNED.has(extname(e.name))) {
        for (const hit of findContactLeaks(readFileSync(p, "utf8"))) out.push({ file: p, hit });
      }
    }
  };
  walk(dist);
  return out;
}
