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

  // h1 span boxes measured on the built / at each viewport; the director fits the formation to this box.
  const VIEWPORTS = [
    { vw: 375, vh: 812, box: { l: 20, t: 179, r: 355, b: 290 } },
    { vw: 768, vh: 1024, box: { l: 88, t: 139, r: 700, b: 342 } },
    { vw: 1440, vh: 900, box: { l: 104, t: 358, r: 716, b: 538 } },
    { vw: 2560, vh: 1080, box: { l: 584, t: 448, r: 1196, b: 628 } },
  ];
  const DUST_DEPTH = 8; // formation units behind the name plane
  const CAM_Z = 5 / Math.tan((35 * Math.PI) / 360); // engine: viewH 10, fov 35deg

  // Formation-unit half extents the dust must reach to cover each viewport from the name's centre, at its deepest.
  function needed() {
    let x = 0;
    let y = 0;
    for (const { vw, vh, box } of VIEWPORTS) {
      const u = Math.min((box.r - box.l) / name.view.w, (box.b - box.t) / name.view.h); // css px per unit
      const persp = CAM_Z / (CAM_Z + (DUST_DEPTH * u * 10) / vh);
      const cx = (box.l + box.r) / 2;
      const cy = (box.t + box.b) / 2;
      x = Math.max(x, Math.max(cx, vw - cx) / u / persp);
      y = Math.max(y, Math.max(cy, vh - cy) / u / persp);
    }
    return { x, y };
  }

  function dustOf(n: number) {
    vi.stubGlobal("document", { createElement: () => stubCanvas() });
    const f = name.build(n, { seed: 7, font: "Archivo" });
    const out: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < n; i++) if (f.pos[i * 4 + 2]! < -1) out.push({ x: f.pos[i * 4]!, y: f.pos[i * 4 + 1]!, z: f.pos[i * 4 + 2]! });
    return out;
  }

  it("spreads its dust over the worst-case viewport extent", () => {
    const n = 40000;
    const dust = dustOf(n);
    const need = needed();
    expect(dust.length).toBeGreaterThan(n * 0.09);
    expect(Math.max(...dust.map((p) => Math.abs(p.x)))).toBeGreaterThanOrEqual(need.x);
    expect(Math.max(...dust.map((p) => Math.abs(p.y)))).toBeGreaterThanOrEqual(need.y);
  });

  it("thins the dust out toward the range edge instead of ending in a box", () => {
    const dust = dustOf(40000);
    const need = needed();
    const radius = (p: { x: number; y: number }) => Math.hypot(p.x / need.x, p.y / need.y);
    // Counts per unit of normalised area: edge annulus (.85..1] vs the core disc (<=.3).
    const edge = dust.filter((p) => radius(p) > 0.85 && radius(p) <= 1).length / (1 - 0.85 ** 2);
    const core = dust.filter((p) => radius(p) <= 0.3).length / 0.3 ** 2;
    expect(edge / core).toBeLessThan(0.35);
    expect(dust.filter((p) => radius(p) > 1).length).toBeGreaterThan(0);
  });

  // The engine's particle texture is size^2: 192 on phones and weak devices, 320 on desktop.
  it.each([192, 320])("keeps real dust in a band along every viewport edge at a %i texture", (size) => {
    const dust = dustOf(size * size);
    const BAND = 0.1; // share of the viewport width or height
    const MIN = 30;
    for (const { vw, vh, box } of VIEWPORTS) {
      const u = Math.min((box.r - box.l) / name.view.w, (box.b - box.t) / name.view.h);
      const cx = (box.l + box.r) / 2;
      const cy = (box.t + box.b) / 2;
      const edges = { left: 0, right: 0, top: 0, bottom: 0 };
      for (const p of dust) {
        const persp = CAM_Z / (CAM_Z + (-p.z * u * 10) / vh);
        const sx = cx + p.x * u * persp;
        const sy = cy - p.y * u * persp;
        if (sy < 0 || sy > vh || sx < 0 || sx > vw) continue;
        if (sx < vw * BAND) edges.left++;
        if (sx > vw * (1 - BAND)) edges.right++;
        if (sy < vh * BAND) edges.top++;
        if (sy > vh * (1 - BAND)) edges.bottom++;
      }
      for (const [side, count] of Object.entries(edges)) expect(count, `${vw}x${vh} ${side}`).toBeGreaterThanOrEqual(MIN);
    }
  });
});
