import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

// Fail closed: everything is scanned except the owner's resume and known binary formats.
const BINARY = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".wasm", ".bin", ".gz", ".br", ".zip",
]);
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)\.([A-Za-z]{2,})/g;
const ASSET_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "woff", "woff2"]);
// Only retina suffixes (icon@2x.png) are asset names; x@host.png is still an address.
const RETINA = /^\d+(\.\d+)?x$/;

// Decoded first so &#64;, &commat;, %40 and @ cannot hide an address or scheme.
function decode(text) {
  return text
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(commat|colon);/gi, (_, n) => (n.toLowerCase() === "commat" ? "@" : ":"))
    .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%(40|3a)/gi, (_, h) => (h === "40" ? "@" : ":"));
}

export function findContactLeaks(raw) {
  const text = decode(raw);
  const hits = [];
  if (/mailto:/i.test(text)) hits.push("mailto:");
  if (/\btel:\s*[+\d(]/i.test(text)) hits.push("tel:");
  for (const m of text.matchAll(EMAIL)) {
    if (RETINA.test(m[1]) && ASSET_EXT.has(m[2].toLowerCase())) continue;
    hits.push(m[0]);
  }
  return hits;
}

/** Throws on a missing dist and returns files so callers can refuse an empty scan. */
export function scanDist(dist, onFile = () => {}) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p === join(dist, "resume.pdf") || BINARY.has(extname(e.name).toLowerCase())) continue;
      else {
        onFile(p);
        for (const hit of findContactLeaks(readFileSync(p, "latin1"))) out.push({ file: p, hit });
      }
    }
  };
  walk(dist);
  return out;
}
