import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FORMATION_IDS, type FormationId } from "../../src/particles/ids";
import { LOADERS } from "../../src/particles/registry";
import { viewFor } from "../../src/particles/scroll";
import { MODE } from "../../src/particles/writer";

const N = 8192;
// Modes whose aux xyz is a second endpoint the particle travels to.
const ENDPOINT = new Set<number>([MODE.FLOW, MODE.DRAW, MODE.CURVE, MODE.TRAVEL]);
// Static points at most this bright are dim filler, not the shape.
const DUST_LEVEL = 6;
// The name is sized from the h1's own box, not from its view; Chicago overflows a phone on purpose.
const SKIP = new Set<FormationId>(["name", "placeholder", "chicago"]);
const bin = (file: string) => {
  const b = readFileSync(new URL(`../../src/particles/data/${file}.bin`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("portrait framing", () => {
  for (const id of FORMATION_IDS.filter((i) => !SKIP.has(i))) {
    it(`${id} fits its portrait view`, async () => {
      const def = (await LOADERS[id]()).formations[id]!;
      const data = def.data ? { data: bin(def.data.includes("chicago") ? "chicago" : "roots") } : {};
      const f = def.build(N, { seed: 7, ...data });
      // A formation that turns shows its full radius; a swinging one springs back to face front.
      const turns = def.view.spin > 0 || (def.view.drag && !def.view.swing);
      let x = 0;
      let y = 0;
      const reach = (px: number, py: number, pz: number) => {
        x = Math.max(x, turns ? Math.hypot(px, pz) : Math.abs(px));
        y = Math.max(y, Math.abs(py));
      };
      for (let i = 0; i < N; i++) {
        const mode = Math.floor(f.aux[i * 4 + 3]! + 1e-4);
        if (mode === MODE.FIELD) continue;
        if (mode === MODE.STATIC && Math.floor(f.pos[i * 4 + 3]!) <= DUST_LEVEL) continue;
        reach(f.pos[i * 4]!, f.pos[i * 4 + 1]!, f.pos[i * 4 + 2]!);
        if (ENDPOINT.has(mode)) reach(f.aux[i * 4]!, f.aux[i * 4 + 1]!, f.aux[i * 4 + 2]!);
      }
      const v = viewFor(def, true);
      expect(x, "x extent inside the portrait view").toBeLessThanOrEqual(v.w / 2);
      expect(y, "y extent inside the portrait view").toBeLessThanOrEqual(v.h / 2);
    });
  }
});
