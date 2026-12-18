// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { flyIn, pushUp } from "../../src/chat/send-motion";

const box = (top: number) => ({ top, left: 0, width: 100, height: 40 }) as DOMRect;
const el = (top: number) => {
  const e = document.createElement("div");
  e.getBoundingClientRect = () => box(top);
  e.animate = vi.fn(() => ({ finished: Promise.resolve() })) as never;
  return e;
};
const reduce = (on: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: on }));

afterEach(() => vi.unstubAllGlobals());

describe("flyIn", () => {
  it("animates translate, scale and background from the input to the bubble", () => {
    reduce(false);
    const b = el(300);
    flyIn(b, box(800));
    const keys = (b.animate as ReturnType<typeof vi.fn>).mock.calls.map((c) => Object.keys(c[0])[0]);
    expect(keys).toEqual(["translate", "scale", "backgroundColor"]);
    expect(b.hasAttribute("data-sending")).toBe(true);
  });

  it("does nothing under reduced motion", () => {
    reduce(true);
    const b = el(300);
    flyIn(b, box(800));
    expect(b.animate).not.toHaveBeenCalled();
    expect(b.hasAttribute("data-sending")).toBe(false);
  });
});

describe("pushUp", () => {
  it("scrolls the new turn to the top and slides earlier turns by the distance moved", () => {
    reduce(false);
    const thread = el(100);
    const turn = el(600);
    const prev = el(400);
    let top = 400;
    prev.getBoundingClientRect = () => box(top);
    thread.scrollTop = 0;
    // Scrolling by the gap moves the earlier turn up by it.
    Object.defineProperty(thread, "scrollTop", { get: () => 0, set: (v: number) => (top = 400 - v) });
    pushUp(thread, turn, [prev]);
    expect(prev.animate).toHaveBeenCalledWith({ translate: ["0 500px", "0 0"] }, expect.anything());
  });
});
