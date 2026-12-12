import { describe, expect, it } from "vitest";
import { GpuTimer } from "../../src/particles/engine";

// Queries resolve after `lag` polls; `disjoint` is consumed on read, as the extension specifies.
function fakeGl(o: { ext?: boolean; lag?: number } = {}) {
  let made = 0;
  const born = new Map<object, number>();
  const ns = new Map<object, number>();
  let polls = 0;
  const gl = {
    QUERY_RESULT: 1,
    QUERY_RESULT_AVAILABLE: 2,
    disjoint: false,
    nextNs: 4e6,
    begun: 0,
    getExtension: (n: string) => (o.ext === false || n !== "EXT_disjoint_timer_query_webgl2" ? null : { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 }),
    createQuery: () => ({ id: made++ }),
    deleteQuery() {},
    beginQuery(_t: number, q: object) {
      gl.begun++;
      born.set(q, polls);
      ns.set(q, gl.nextNs);
    },
    endQuery() {},
    getParameter(p: number) {
      polls++;
      if (p !== 11) return null;
      const d = gl.disjoint;
      gl.disjoint = false;
      return d;
    },
    getQueryParameter(q: object, p: number) {
      return p === 2 ? polls - born.get(q)! >= (o.lag ?? 1) : ns.get(q);
    },
  };
  return gl;
}
const frame = (t: GpuTimer) => (t.begin(), t.end());

describe("GpuTimer", () => {
  it("is absent without the extension", () => {
    expect(GpuTimer.create(fakeGl({ ext: false }) as never)).toBeNull();
  });
  it("reports ms a frame late and only once", () => {
    const gl = fakeGl();
    const t = GpuTimer.create(gl as never)!;
    frame(t);
    expect(t.take()).toBe(-1);
    frame(t);
    expect(t.take()).toBe(4);
    expect(t.take()).toBe(-1);
  });
  it("discards every query in flight after a disjoint event", () => {
    const gl = fakeGl({ lag: 3 });
    const t = GpuTimer.create(gl as never)!;
    frame(t);
    frame(t);
    gl.disjoint = true;
    frame(t);
    frame(t);
    expect(t.take()).toBe(-1);
    for (let i = 0; i < 4; i++) frame(t);
    expect(t.take()).toBe(4);
  });
  it("discards zero results and skips timing when the ring is full", () => {
    const gl = fakeGl({ lag: 100 });
    gl.nextNs = 0;
    const t = GpuTimer.create(gl as never)!;
    for (let i = 0; i < 10; i++) frame(t);
    expect(gl.begun).toBe(4);
    expect(t.take()).toBe(-1);
  });
});
