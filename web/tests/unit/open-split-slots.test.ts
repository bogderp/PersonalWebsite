import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { name } from "../../src/particles/formations/name";
import { MODE } from "../../src/particles/writer";

const N = 16384;
const sky = () => {
  const b = readFileSync(new URL("../../src/particles/data/skyline.bin", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

// Paints each filled line as a solid box, enough to exercise the glyph sampling path.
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

type Split = { sky: number; name: number };
const build = (split: Split) => name.build(N, { seed: 7, font: "Archivo", data: sky(), split });
const mode = (aux: Float32Array, i: number) => Math.floor(aux[i * 4 + 3]! + 1e-4);

function compare(a: Split, b: Split) {
  const A = build(a);
  const B = build(b);
  let flipped = 0, changed = 0, movedInPlace = 0;
  for (let i = 0; i < N; i++) {
    const flip = mode(A.aux, i) !== mode(B.aux, i);
    let diff = false;
    for (let c = 0; c < 4; c++) diff ||= A.pos[i * 4 + c] !== B.pos[i * 4 + c] || A.aux[i * 4 + c] !== B.aux[i * 4 + c];
    if (flip) flipped++;
    if (diff) changed++;
    if (diff && !flip) movedInPlace++;
  }
  return { flipped, changed, movedInPlace };
}

describe("opening split is slot-stable", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["skyline 30 -> 31, dust locked", { sky: 0.3, name: 0.6 }, { sky: 0.31, name: 0.59 }, 0.01],
    ["skyline 30 -> 80, dust locked", { sky: 0.3, name: 0.6 }, { sky: 0.8, name: 0.1 }, 0.5],
    ["name 60 -> 40, skyline locked", { sky: 0.3, name: 0.6 }, { sky: 0.3, name: 0.4 }, 0.2],
  ])("%s: only slots whose group flipped change, the rest are byte-identical", (_l, a, b, share) => {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    const r = compare(a, b);
    expect(r.movedInPlace).toBe(0);
    expect(r.changed).toBe(r.flipped);
    expect(Math.abs(r.flipped - share * N)).toBeLessThanOrEqual(2);
  });

  it("page dust shows the same share of its points at any split", () => {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    for (const split of [{ sky: 0.3, name: 0.6 }, { sky: 0.2, name: 0.3 }]) {
      const f = build(split);
      const keep = new Set<number>();
      for (let i = 0; i < N; i++) if (mode(f.aux, i) === MODE.FIELD) keep.add(Math.round((f.aux[i * 4 + 3]! % 1) * 1000));
      expect([...keep]).toEqual([700]);
    }
  });
});
