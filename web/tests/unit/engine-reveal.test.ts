import { describe, expect, it } from "vitest";
import { Engine, type FrameInput } from "../../src/particles/engine";

// A WebGL2 stand-in that compiles everything and records the last value of each named uniform.
function fakeCanvas() {
  const uniforms = new Map<string, number>();
  const ints = new Map<string, number[]>();
  const fn = (name: string) => {
    if (name === "getExtension") return (n: string) => (n === "EXT_color_buffer_float" ? {} : null);
    if (name === "getShaderParameter" || name === "getProgramParameter") return () => true;
    if (name === "checkFramebufferStatus") return () => 0x8cd5;
    if (name === "getUniformLocation") return (_p: unknown, n: string) => ({ n });
    if (name === "getParameter") return () => "fake";
    if (name === "uniform1i" || name === "uniform1f")
      return (l: { n: string }, v: number) => {
        uniforms.set(l.n, v);
        if (name === "uniform1i") ints.set(l.n, [...(ints.get(l.n) ?? []), v]);
      };
    return () => ({});
  };
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => (k === "FRAMEBUFFER_COMPLETE" ? 0x8cd5 : /^[A-Z0-9_]+$/.test(k) ? 1 : fn(k)),
  });
  const canvas = { width: 1, height: 1, getContext: () => gl, addEventListener() {}, removeEventListener() {} };
  return { canvas: canvas as unknown as HTMLCanvasElement, uniforms, ints };
}

const side = { index: 0, rot: new Float32Array(9), delta: new Float32Array(9), off: new Float32Array(3), scale: 1, draw: 1, c0: new Float32Array(3), c1: new Float32Array(3) };
const input = (time: number) =>
  ({ a: side, b: side, morph: 0, time, dt: 1 / 60, intro: 1, mouse: new Float32Array(3), mouseVel: new Float32Array(3), mouseOn: 0, yaw: 0, pitch: 0, hot: new Float32Array(3), beat: 0, dispersion: 0, alt: new Float32Array(9), pulse: 0 }) as unknown as FrameInput;

describe("quality step-up reveal", () => {
  it("snaps revealed rows on the next sim step, then fades them in", () => {
    const { canvas, uniforms, ints } = fakeCanvas();
    const e = new Engine(canvas, { size: 192, simulate: true, theme: "dark" });
    e.setFormation(0, { pos: new Float32Array(192 * 192 * 4), aux: new Float32Array(192 * 192 * 4) } as never);
    e.resize(100, 100, 1);
    e.setFraction(0.5);
    e.frame(input(1));
    expect(uniforms.get("uFadeRow")).toBeGreaterThan(192);
    ints.set("uSnapRow", []);
    e.setFraction(1);
    e.frame(input(2));
    expect(ints.get("uSnapRow")![0]).toBe(96);
    expect(uniforms.get("uFadeRow")).toBe(96);
    expect(uniforms.get("uFade")).toBe(0);
    e.frame(input(2.2));
    expect(ints.get("uSnapRow")!.at(-1)).toBeGreaterThan(192);
    expect(uniforms.get("uFade")).toBeCloseTo(0.5);
    e.frame(input(2.5));
    expect(uniforms.get("uFadeRow")).toBeGreaterThan(192);
  });
  it("hides nothing on a step down", () => {
    const { canvas, uniforms, ints } = fakeCanvas();
    const e = new Engine(canvas, { size: 192, simulate: true, theme: "dark" });
    e.setFormation(0, { pos: new Float32Array(192 * 192 * 4), aux: new Float32Array(192 * 192 * 4) } as never);
    e.resize(100, 100, 1);
    e.setFraction(0.5);
    e.frame(input(1));
    expect(Math.min(...ints.get("uSnapRow")!)).toBeGreaterThan(192);
    expect(uniforms.get("uFadeRow")).toBeGreaterThan(192);
  });
});
