// Builds src/particles/data/roots.bin from scripts/data/roots-source.json.
// Outlines: Natural Earth 1:50m admin-0 (Romania) and admin-1 (Michigan), public domain,
// https://www.naturalearthdata.com/ . Refresh the source: node build-roots-data.mjs <admin0.geojson> <admin1.geojson>
// Format (little endian): u16 count0, u16 count1, then count0+count1 pairs of i16 (lon, lat) in 1/100 degree.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(here, "data", "roots-source.json");
const OUT = join(here, "..", "src", "particles", "data", "roots.bin");
const EPS = 0.008;

const ring = (f) =>
  f.geometry.type === "Polygon"
    ? f.geometry.coordinates[0]
    : f.geometry.coordinates.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];

function extract(admin0, admin1) {
  const ro = JSON.parse(readFileSync(admin0, "utf8")).features.find((f) => f.properties.ADMIN === "Romania");
  const mi = JSON.parse(readFileSync(admin1, "utf8")).features.find(
    (f) => f.properties.name === "Michigan" && f.properties.admin === "United States of America",
  );
  const round = (r) => r.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]);
  mkdirSync(dirname(SOURCE), { recursive: true });
  writeFileSync(SOURCE, JSON.stringify({ romania: round(ring(ro)), michigan: round(ring(mi)) }));
}

// Douglas-Peucker on an open polyline.
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let worst = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
    if (d > worst) [worst, at] = [d, i];
  }
  if (worst <= eps) return [a, b];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

if (process.argv[2] && process.argv[3]) extract(process.argv[2], process.argv[3]);
const src = JSON.parse(readFileSync(SOURCE, "utf8"));
const rings = [src.romania, src.michigan].map((r) => simplify(r.slice(0, -1), EPS));
const buf = Buffer.alloc(4 + rings.reduce((n, r) => n + r.length * 4, 0));
buf.writeUInt16LE(rings[0].length, 0);
buf.writeUInt16LE(rings[1].length, 2);
let o = 4;
for (const r of rings) {
  for (const [lon, lat] of r) {
    buf.writeInt16LE(Math.round(lon * 100), o);
    buf.writeInt16LE(Math.round(lat * 100), o + 2);
    o += 4;
  }
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, buf);
console.log(`roots.bin: ${rings[0].length} + ${rings[1].length} points, ${buf.length} bytes`);
