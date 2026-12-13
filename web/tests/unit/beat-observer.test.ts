import { afterEach, describe, expect, it, vi } from "vitest";
import { observeBeats } from "../../src/lib/beat-observer";
import { onBeat, resetForTest } from "../../src/lib/analytics";

type Cb = (e: { target: unknown; isIntersecting: boolean }[]) => void;
let cb: Cb;
class FakeIO {
  constructor(c: Cb) {
    cb = c;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}
const IO = FakeIO as unknown as typeof IntersectionObserver;
const el = (id: string) => ({ id, closest: () => ({ id: "act" }) }) as unknown as Element;
const hit = (t: Element) => cb([{ target: t, isIntersecting: true }]);
afterEach(() => vi.unstubAllGlobals());

describe("observeBeats", () => {
  it("fires a beat once even if it re-enters view", () => {
    const [a, b] = [el("a"), el("b")];
    const fire = vi.fn();
    observeBeats([a, b], fire, () => false, IO);
    hit(b);
    hit(b);
    expect(fire).toHaveBeenCalledExactlyOnceWith({ index: 1, el: b });
  });

  it("stays silent while the director is running", () => {
    const a = el("a");
    const fire = vi.fn();
    observeBeats([a], fire, () => true, IO);
    hit(a);
    expect(fire).not.toHaveBeenCalled();
  });

  it("ignores non-intersecting entries", () => {
    const a = el("a");
    const fire = vi.fn();
    observeBeats([a], fire, () => false, IO);
    cb([{ target: a, isIntersecting: false }]);
    expect(fire).not.toHaveBeenCalled();
  });

  it("shares dedupe with the director path via onBeat", () => {
    resetForTest();
    const track = vi.fn();
    vi.stubGlobal("window", { umami: { track } });
    vi.stubGlobal("navigator", { doNotTrack: null });
    vi.stubGlobal("document", { querySelector: () => null, documentElement: { dataset: {} } });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const a = el("a");
    observeBeats([a], onBeat, () => false, IO);
    hit(a);
    onBeat({ index: 0, el: a });
    expect(track).toHaveBeenCalledExactlyOnceWith("Screen 01", expect.objectContaining({ act: "act", index: 0, id: "a" }));
  });
});
