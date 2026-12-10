import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formations } from "../../src/particles/formations/chicago";
import { MODE } from "../../src/particles/writer";

const BIN = new URL("../../src/particles/data/skyline.bin", import.meta.url);
const read = (u: URL) => {
  const b = readFileSync(u);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

// GEN_SKYLINE=1 npx vitest run tests/unit/skyline-data.test.ts rewrites skyline.bin from chicago.bin.
describe("skyline data", () => {
  it.runIf(process.env.GEN_SKYLINE)("flattens the Chicago model into a front-on silhouette", () => {
    const f = formations.chicago!.build(160000, { seed: 3, data: read(new URL("../../src/particles/data/chicago.bin", import.meta.url)) });
    const pts: number[][] = [];
    for (let i = 0; i < 160000; i++) {
      if (Math.floor(f.aux[i * 4 + 3]! + 1e-4) !== MODE.STATIC) continue;
      pts.push([f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!, f.pos[i * 4 + 3]!]);
    }
    const ys = pts.map((p) => p[1]!).sort((a, b) => a - b);
    const xs = pts.map((p) => p[0]!).sort((a, b) => a - b);
    const q = (a: number[], t: number) => a[Math.floor(t * (a.length - 1))]!;
    console.log("n", pts.length, "x", q(xs, 0), q(xs, 0.01), q(xs, 0.99), q(xs, 1), "y", q(ys, 0), q(ys, 0.05), q(ys, 0.5), q(ys, 0.99), q(ys, 1));
    const x0 = q(xs, 0.005), x1 = q(xs, 0.995), y0 = q(ys, 0.02), y1 = q(ys, 1);
    const out = new Int16Array(pts.length * 3);
    let m = 0;
    for (const [k, [x, y, , w]] of pts.entries()) {
      if (k % 4 || x! < x0 || x! > x1 || y! < y0) continue;
      out[m++] = Math.round(((x! - x0) / (x1 - x0)) * 2 * 32767 - 32767);
      out[m++] = Math.round(((y! - y0) / (y1 - y0)) * 32767);
      out[m++] = Math.round(w! * 1000);
    }
    writeFileSync(BIN, new Uint8Array(out.buffer, 0, m * 2));
    console.log("kept", m / 3, "height/halfwidth", ((y1 - y0) / ((x1 - x0) / 2)).toFixed(3));
  });
  it("ships a non-empty skyline", () => {
    expect(read(BIN).byteLength).toBeGreaterThan(6 * 1000);
  });
});
