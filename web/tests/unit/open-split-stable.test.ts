import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { name } from "../../src/particles/formations/name";
import { MODE } from "../../src/particles/writer";

const N = 8192;
const sky = () => {
  const b = readFileSync(new URL("../../src/particles/data/skyline.bin", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

// A 2D context that paints each filled line as a solid box, enough to exercise the sampling path.
function stubCanvas() {
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const cv = { width: 0, height: 0, getContext: () => ctx };
  const ctx = {
    font: "",
    measureText: (t: string) => ({ width: t.length * 100, fontBoundingBoxAscent: 190, fontBoundingBoxDescent: 40 }),
    fillText(t: string, x: number, y: number) {
      boxes.push({ x, y: y - 150, w: t.length * 100, h: 150 });
    },
    clearRect() {
      boxes.length = 0;
    },
    getImageData(_x: number, _y: number, w: number, h: number) {
      const d = new Uint8ClampedArray(w * h * 4);
      for (const b of boxes)
        for (let y = b.y; y < b.y + b.h && y < h; y++)
          for (let x = b.x; x < b.x + b.w && x < w; x++) d[(y * w + x) * 4 + 3] = 255;
      return { data: d };
    },
  };
  return cv;
}

// Dots keyed by position, colour, brightness and aux; the field's u is its keep odds, which follows the group size.
function groups(split: { sky: number; name: number }) {
  const f = name.build(N, { seed: 7, font: "Archivo", data: sky(), split });
  const out: Record<string, Set<string>> = { name: new Set(), sky: new Set(), dust: new Set() };
  for (let i = 0; i < N; i++) {
    const m = Math.floor(f.aux[i * 4 + 3]! + 1e-4);
    const g = m === MODE.STATIC ? "name" : m === MODE.SKY ? "sky" : "dust";
    const u = g === "dust" ? 0 : f.aux[i * 4 + 3]! % 1;
    out[g]!.add([...f.pos.slice(i * 4, i * 4 + 4), ...f.aux.slice(i * 4, i * 4 + 3), m, u].join("|"));
  }
  return out;
}

describe("opening split resizing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["name grows, dust locked", { sky: 0.3, name: 0.6 }, { sky: 0.25, name: 0.65 }],
    ["skyline grows, dust locked", { sky: 0.3, name: 0.6 }, { sky: 0.35, name: 0.55 }],
    ["dust grows, skyline locked", { sky: 0.3, name: 0.6 }, { sky: 0.3, name: 0.5 }],
  ])("%s: every dot of the smaller group survives in the larger", (_l, a, b) => {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    const A = groups(a);
    const B = groups(b);
    for (const g of ["name", "sky", "dust"] as const) {
      const [small, big] = A[g]!.size <= B[g]!.size ? [A[g]!, B[g]!] : [B[g]!, A[g]!];
      expect(small.size).toBeGreaterThan(0);
      const missing = [...small].filter((k) => !big.has(k));
      expect({ g, missing: missing.length }).toEqual({ g, missing: 0 });
    }
  });
});
