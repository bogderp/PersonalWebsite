// Packs web/scripts/data/chicago-sources.json into src/particles/data/chicago.bin.
// Tower list: Wikipedia "List of tallest buildings in Chicago", pinnacle table (CC BY-SA 4.0), retrieved 2026-12-10.
// Outlines: (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright), retrieved 2026-12-10;
// Navy Pier buildings and the Centennial Wheel retrieved 2026-12-11, the Museum Campus and Burnham Harbor 2026-12-10, via Overpass;
// Marina City, Wrigley, Tribune, the Mart, Wolf Point, Crown Fountain, the Art Institute and Soldier Field's parts 2026-12-10, via the OSM API.
// Layout: "CHI1", u16 count, then per polyline u8 kind, u16 n, n x (i16 east, i16 north) in half metres from State and Madison.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

export const KIND = { main: 0, north: 1, south: 2, shore: 3, pier: 4, fountain: 5, tower: 6, pierBuilding: 7, wheel: 8, museum: 9, soldierField: 10, harbor: 11,
  marina: 12, wrigley: 13, tribune: 14, mart: 15, wolfPoint: 16, crownPool: 17, crownTower: 18, artInstitute: 19, sfColonnade: 20, sfBowl: 21,
};
const HERE = fileURLToPath(new URL(".", import.meta.url));
const SOURCES = `${HERE}data/chicago-sources.json`;
const OUT = `${HERE}../src/particles/data/chicago.bin`;
const HALF_M = 2;

function project(origin, [lat, lon]) {
  const m = 111320;
  return [(lon - origin.lon) * m * Math.cos((origin.lat * Math.PI) / 180), (lat - origin.lat) * m];
}

// Douglas-Peucker on an open or closed path (closed paths keep their first point).
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1;
    let at = 0;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      const dd = len < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : d;
      if (dd > worst) [worst, at] = [dd, i];
    }
    if (worst > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export function buildChicagoBin(src) {
  const polys = [];
  const add = (kind, ll, tol) => {
    const pts = simplify(ll.map((p) => project(src.origin, p)), tol);
    polys.push({ kind, pts: pts.map(([e, n]) => [Math.round(e * HALF_M), Math.round(n * HALF_M)]) });
  };
  add(KIND.main, src.river.main.pts, 1.5);
  add(KIND.north, src.river.north.pts, 1.5);
  add(KIND.south, src.river.south.pts, 1.5);
  add(KIND.shore, src.shore.pts, 0);
  add(KIND.pier, src.navyPier.pts, 1);
  add(KIND.fountain, src.fountain.pts, 0.5);
  for (const t of src.towers) add(KIND.tower, t.footprint, 1.2);
  for (const b of src.pierBuildings) add(KIND.pierBuilding, b.footprint, 1);
  add(KIND.wheel, src.wheel.footprint, 0.5);
  for (const m of src.museums) add(KIND.museum, m.footprint, 1);
  add(KIND.soldierField, src.soldierField.footprint, 2);
  for (const b of src.harbor.basins) add(KIND.harbor, b, 4);
  const poi = src.pois;
  for (const t of poi.marina.towers) add(KIND.marina, t, 0.3);
  for (const b of poi.wrigley.parts) add(KIND.wrigley, b, 0.5);
  add(KIND.tribune, poi.tribune.footprint, 0.5);
  add(KIND.mart, poi.mart.footprint, 1);
  for (const t of poi.wolfPoint.towers) add(KIND.wolfPoint, t, 1);
  add(KIND.crownPool, poi.crown.pool, 0.2);
  for (const t of poi.crown.towers) add(KIND.crownTower, t, 0.2);
  add(KIND.artInstitute, poi.artInstitute.footprint, 1);
  for (const c of src.soldierField.colonnades.parts) add(KIND.sfColonnade, c, 1);
  for (const b of src.soldierField.bowl.parts) add(KIND.sfBowl, b, 1.5);
  let size = 6;
  for (const p of polys) size += 3 + p.pts.length * 4;
  const buf = Buffer.alloc(size);
  buf.write("CHI1", 0, "latin1");
  buf.writeUInt16LE(polys.length, 4);
  let o = 6;
  for (const p of polys) {
    buf.writeUInt8(p.kind, o);
    buf.writeUInt16LE(p.pts.length, o + 1);
    o += 3;
    for (const [e, n] of p.pts) {
      buf.writeInt16LE(e, o);
      buf.writeInt16LE(n, o + 2);
      o += 4;
    }
  }
  return buf;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bin = buildChicagoBin(JSON.parse(readFileSync(SOURCES, "utf8")));
  writeFileSync(OUT, bin);
  console.log(`chicago.bin: ${bin.length} bytes`);
}
