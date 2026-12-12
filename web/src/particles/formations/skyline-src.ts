// Which skyline file to read: the packed one only with ?skyline=packed (owner A/B; see scripts/pack-skyline.mjs).
import plainUrl from "../data/skyline.bin?url&no-inline";
import packedUrl from "../data/skyline.packed.bin?url&no-inline";

export const SKY_PACKED = typeof location !== "undefined" && new URLSearchParams(location.search).get("skyline") === "packed";
export const skylineUrl = SKY_PACKED ? packedUrl : plainUrl;

/** Packed planes (Uint16 x deltas, Int16 y) back to the x,y,z triples the formation reads. */
export function unpackSkyline(buf: ArrayBuffer): Int16Array {
  const n = buf.byteLength / 4;
  const dx = new Uint16Array(buf, 0, n);
  const y = new Int16Array(buf, n * 2, n);
  const out = new Int16Array(n * 3);
  let x = -32768;
  for (let i = 0; i < n; i++) {
    x += dx[i]!;
    out[i * 3] = x;
    out[i * 3 + 1] = y[i]!;
  }
  return out;
}
