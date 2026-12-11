import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formations as nameFormations } from "../../src/particles/formations/name";
import { formations as rootsFormations } from "../../src/particles/formations/roots";
import { MODE } from "../../src/particles/writer";
import { expectWellFormed } from "./helpers/formation";

const N = 4096;
const data = () => {
  const b = readFileSync(new URL("../../src/particles/data/roots.bin", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const roots = rootsFormations.roots!;
const name = nameFormations.name!;
const travel = (a: Float32Array) => Array.from({ length: a.length / 4 }, (_, i) => i).filter((i) => Math.floor(a[i * 4 + 3]!) === MODE.TRAVEL);

describe("roots", () => {
  it("is well formed at 4096 with its data loaded from disk", () => {
    expectWellFormed({ ...roots, build: (n, ctx) => roots.build(n, { ...ctx, data: data() }) }, N);
  });

  it("declares its data file and the three flag tones per theme", () => {
    expect(roots.data).toBeTruthy();
    for (const t of ["dark", "light"] as const) {
      const a = roots.alt!(t);
      expect(a).toHaveLength(9);
      expect(Array.from(a).every((v) => v >= 0 && v <= 1)).toBe(true);
    }
    expect(Array.from(roots.alt!("dark"))).not.toEqual(Array.from(roots.alt!("light")));
  });

  it("starts Romania east of where Michigan lands, earliest leavers eastmost", () => {
    const f = roots.build(N, { seed: 7, data: data() });
    const ids = travel(f.aux).sort((a, b) => (f.aux[a * 4 + 3]! % 1) - (f.aux[b * 4 + 3]! % 1));
    const tenth = Math.floor(ids.length / 10);
    const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
    const startX = (i: number) => f.pos[i * 4]!;
    expect(mean(ids.slice(0, tenth).map(startX))).toBeGreaterThan(mean(ids.slice(-tenth).map(startX)));
    expect(Math.min(...ids.map(startX))).toBeGreaterThan(0);
  });

  it("sends every TRAVEL particle to a target inside the Michigan bounding box", () => {
    const f = roots.build(N, { seed: 7, data: data() });
    const ids = travel(f.aux);
    expect(ids.length).toBeGreaterThan(N * 0.8);
    // Michigan's box in world units: west of centre, roughly as tall as Romania is wide.
    const box = { x0: -7.5, x1: -1.5, y0: -4, y1: 4 };
    for (const i of ids) {
      const x = f.aux[i * 4]!, y = f.aux[i * 4 + 1]!;
      expect(x).toBeGreaterThanOrEqual(box.x0);
      expect(x).toBeLessThanOrEqual(box.x1);
      expect(y).toBeGreaterThanOrEqual(box.y0);
      expect(y).toBeLessThanOrEqual(box.y1);
    }
    const ys = ids.map((i) => f.aux[i * 4 + 1]!);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2.5);
  });

  it("uses all three flag tones, blue to red from west to east", () => {
    const f = roots.build(N, { seed: 7, data: data() });
    const tone = (i: number) => Math.floor((f.pos[i * 4 + 3]! % 1) * 3);
    const ids = travel(f.aux);
    const meanX = (k: number) => {
      const xs = ids.filter((i) => tone(i) === k).map((i) => f.pos[i * 4]!);
      return xs.reduce((s, v) => s + v, 0) / xs.length;
    };
    expect(meanX(0)).toBeLessThan(meanX(1));
    expect(meanX(1)).toBeLessThan(meanX(2));
  });
});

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

describe("name", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is main-thread, well formed, and centred on the origin", () => {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    expect(name.thread).toBe("main");
    expectWellFormed({ ...name, build: (n, ctx) => name.build(n, { ...ctx, font: "Archivo" }) }, N);
    const f = name.build(N, { seed: 7, font: "Archivo" });
    let sx = 0;
    let cnt = 0;
    for (let i = 0; i < N; i++) if (Math.floor(f.aux[i * 4 + 3]!) === MODE.STATIC && f.pos[i * 4 + 2]! > -1) (sx += f.pos[i * 4]!), cnt++;
    expect(Math.abs(sx / cnt)).toBeLessThan(name.view.w * 0.15);
  });
  it("tags each name dot with its glyph, left to right then line by line", () => {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    const f = name.build(N, { seed: 7, font: "Archivo" });
    const pts: { x: number; y: number; g: number }[] = [];
    for (let i = 0; i < N; i++)
      if (f.aux[i * 4]! >= 1 && Math.floor(f.aux[i * 4 + 3]!) === MODE.STATIC) pts.push({ x: f.pos[i * 4]!, y: f.pos[i * 4 + 1]!, g: f.aux[i * 4]! - 1 });
    expect(pts.length).toBeGreaterThan(N * 0.5);
    const top = pts.filter((p) => p.y > 0.3);
    const low = pts.filter((p) => p.y < -0.3);
    expect(Math.max(...top.map((p) => p.g))).toBeLessThan(Math.min(...low.map((p) => p.g)));
    const left = top.filter((p) => p.x < -3);
    const right = top.filter((p) => p.x > 3);
    expect(Math.max(...left.map((p) => p.g))).toBeLessThan(Math.min(...right.map((p) => p.g)));
  });
});
