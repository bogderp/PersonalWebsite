import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { htmlRoutes, routeChunks, scriptsInHtml } from "./budget-lib.mjs";

const GSAP_CORE = new Set(["index", "gsap-core", "CSSPlugin", "all"]);

export function packageName(source) {
  const nm = source.lastIndexOf("node_modules/");
  if (nm === -1) {
    const clean = source.replace(/^(\.\.\/|\.\/)+/, "").replace(/^\0/, "");
    const i = clean.indexOf("src/");
    return i === -1 ? clean : clean.slice(i);
  }
  const parts = source.slice(nm + "node_modules/".length).split("/");
  const scope = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
  if (scope !== "gsap") return scope;
  const file = (parts[1] ?? "").replace(/\.[cm]?js$/, "");
  return parts.length === 2 && !GSAP_CORE.has(file) ? `gsap/${file}` : "gsap";
}

// Splits a chunk's gzip size across packages by source length; the rounding remainder goes to the largest row.
export function attribute(map, gzipBytes) {
  const weights = new Map();
  map.sources.forEach((s, i) => {
    const pkg = packageName(s);
    weights.set(pkg, (weights.get(pkg) ?? 0) + (map.sourcesContent?.[i]?.length ?? 0));
  });
  const total = [...weights.values()].reduce((a, b) => a + b, 0);
  const rows = [...weights].map(([pkg, w]) => ({
    pkg,
    bytes: total === 0 ? (weights.size === 1 ? gzipBytes : 0) : Math.round((gzipBytes * w) / total),
  }));
  if (!rows.length) return [{ pkg: "(unmapped)", bytes: gzipBytes }];
  if (total === 0 && rows.length > 1) return [{ pkg: "(no sourcesContent)", bytes: gzipBytes }];
  const drift = gzipBytes - rows.reduce((n, r) => n + r.bytes, 0);
  if (drift && total !== 0) rows.reduce((a, b) => (b.bytes > a.bytes ? b : a)).bytes += drift;
  return rows;
}

function main() {
  const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  const read = (p) => {
    try {
      return readFileSync(join(dist, p), "utf8");
    } catch {
      return undefined;
    }
  };
  const perChunk = new Map();
  const rowsFor = (chunk) => {
    if (!perChunk.has(chunk)) {
      const gz = gzipSync(readFileSync(join(dist, chunk))).length;
      const mapFile = join(dist, `${chunk}.map`);
      perChunk.set(
        chunk,
        existsSync(mapFile)
          ? attribute(JSON.parse(readFileSync(mapFile, "utf8")), gz)
          : [{ pkg: `${chunk} (no source map; REPORT_SOURCEMAP=1 build?)`, bytes: gz }],
      );
    }
    return perChunk.get(chunk);
  };
  for (const route of htmlRoutes(dist).sort()) {
    const html = read(route.endsWith("/") ? `${route}index.html` : route);
    const chunks = routeChunks(html, scriptsInHtml(html), read);
    const byPkg = new Map();
    for (const c of chunks)
      for (const { pkg, bytes } of rowsFor(c)) byPkg.set(pkg, (byPkg.get(pkg) ?? 0) + bytes);
    const total = [...byPkg.values()].reduce((a, b) => a + b, 0);
    console.log(`\n${route}  ${(total / 1024).toFixed(1)} KB gzip, ${chunks.length} chunks`);
    for (const [pkg, bytes] of [...byPkg].sort((a, b) => b[1] - a[1]))
      console.log(`  ${(bytes / 1024).toFixed(2).padStart(7)} KB  ${pkg}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
