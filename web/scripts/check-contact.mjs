import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanDist } from "./contact-scan-lib.mjs";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
let scanned = 0;
const hits = scanDist(dist, () => scanned++);
for (const { file, hit } of hits) console.error(`error: contact detail "${hit}" in ${file}`);
if (!scanned) {
  console.error("error: contact scan found no files in dist; refusing to report clean");
  process.exit(1);
}
if (hits.length) process.exit(1);
console.log(`contact scan: clean (${scanned} files)`);
