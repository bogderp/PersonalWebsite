import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanDist } from "./contact-scan-lib.mjs";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const hits = scanDist(dist);
for (const { file, hit } of hits) console.error(`error: contact detail "${hit}" in ${file}`);
if (hits.length) process.exit(1);
console.log("contact scan: clean");
