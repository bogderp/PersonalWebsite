// Optional repack of skyline.bin: x,y only, sorted by x, x delta-coded (planes: Uint16 dx[], Int16 y[]).
// Read when the URL has ?skyline=packed; delete this, skyline-src.ts and the decode in name.ts to drop it.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dir = new URL("../src/particles/data/", import.meta.url);
const src = readFileSync(new URL("skyline.bin", dir));
const sky = new Int16Array(src.buffer, src.byteOffset, src.byteLength / 2);
const pts = [];
for (let j = 0; j + 2 < sky.length; j += 3) pts.push([sky[j], sky[j + 1]]);
pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const dx = new Uint16Array(pts.length);
const y = new Int16Array(pts.length);
let prev = -32768;
pts.forEach(([px, py], i) => {
  dx[i] = px - prev;
  prev = px;
  y[i] = py;
});
const out = Buffer.concat([Buffer.from(dx.buffer), Buffer.from(y.buffer)]);
writeFileSync(new URL("skyline.packed.bin", dir), out);
console.log(`points ${pts.length}: ${src.length} -> ${out.length} B, gzip ${gzipSync(src, { level: 9 }).length} -> ${gzipSync(out, { level: 9 }).length}`);
