// One-shot: node scripts/split-spoilers.mjs <build-log.yaml> <public-out.yaml> <private-out.yaml>
import { readFileSync, writeFileSync } from "node:fs";
import { splitSpoilers, stringifyPrivate } from "../src/lib/spoiler-private.ts";

const [src, pub, priv] = process.argv.slice(2);
if (!src || !pub || !priv) {
  console.error("usage: split-spoilers.mjs <build-log.yaml> <public-out.yaml> <private-out.yaml>");
  process.exit(2);
}
const out = splitSpoilers(readFileSync(src, "utf8"));
writeFileSync(pub, out.publicYaml);
writeFileSync(priv, stringifyPrivate(out.priv));
console.log(`spans: ${Object.keys(out.priv.spans).length}, eggs: ${Object.keys(out.priv.eggs).length}`);
