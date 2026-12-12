// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CRASH, createCrash, createOverlay, respawnPose } from "../../src/particles/crash";
import { SKY_BOUNDS as B, SKY_DOWN_MS } from "../../src/particles/sky-protocol";

const run = (c: ReturnType<typeof createCrash>, ms: number, step = 16) => {
  for (let t = 0; t < ms; t += step) c.step(step);
};

describe("respawnPose", () => {
  it.each([
    ["w", (p: ReturnType<typeof respawnPose>) => p.e === B.e[0] + B.soft + 300],
    ["e", (p: ReturnType<typeof respawnPose>) => p.e === B.e[1] - B.soft - 300],
    ["s", (p: ReturnType<typeof respawnPose>) => p.n === B.n[0] + B.soft + 300],
    ["n", (p: ReturnType<typeof respawnPose>) => p.n === B.n[1] - B.soft - 300],
  ] as const)("edge %s sits 300 m inside the soft zone at h 250, heading at the centre", (edge, onEdge) => {
    for (const r of [0, 0.5, 1]) {
      const p = respawnPose(edge, () => r);
      expect(onEdge(p)).toBe(true);
      expect(p.h).toBe(250);
      const toC = (Math.atan2(600 - p.e, -600 - p.n) * 180) / Math.PI;
      expect(p.hdg).toBeCloseTo(toC, 6);
      // Flying that heading moves closer to the centre.
      const q = { e: p.e + Math.sin((p.hdg * Math.PI) / 180) * 100, n: p.n + Math.cos((p.hdg * Math.PI) / 180) * 100 };
      expect(Math.hypot(q.e - 600, q.n + 600)).toBeLessThan(Math.hypot(p.e - 600, p.n + 600));
    }
  });
  it("offsets along the edge stay in its middle 60%", () => {
    const lo = respawnPose("n", () => 0), hi = respawnPose("n", () => 1);
    expect(lo.e).toBeCloseTo(B.e[0] + 0.2 * (B.e[1] - B.e[0]));
    expect(hi.e).toBeCloseTo(B.e[0] + 0.8 * (B.e[1] - B.e[0]));
    const w = respawnPose("w", () => 0.5);
    expect(w.n).toBeCloseTo((B.n[0] + B.n[1]) / 2);
  });
});

describe("crash timeline", () => {
  it("respawns inside the server's down window", () => {
    expect(CRASH.respawn).toBeLessThan(SKY_DOWN_MS);
  });
  it("booms 0..1 in 0.5 s, covers to black, respawns once, clears, then autopilots and ends", () => {
    let respawns = 0;
    const c = createCrash(false, () => respawns++);
    expect(c.boom).toBe(0);
    expect(c.cover).toBe(0);
    expect(c.down()).toBe(true);
    run(c, 250);
    expect(c.boom).toBeGreaterThan(0.5);
    expect(c.cover).toBeLessThan(0.5);
    run(c, 304);
    expect(c.boom).toBe(1);
    expect(c.cover).toBe(1);
    run(c, 500);
    expect(c.cover).toBe(1);
    expect(respawns).toBe(0);
    run(c, CRASH.respawn - 1054 + 16);
    expect(respawns).toBe(1);
    expect(c.down()).toBe(false);
    expect(c.auto()).toBe(true);
    expect(c.boom).toBe(0);
    run(c, CRASH.fadeIn + 16);
    expect(c.cover).toBe(0);
    expect(c.auto()).toBe(true);
    run(c, CRASH.auto);
    expect(c.auto()).toBe(false);
    expect(c.done()).toBe(true);
    expect(respawns).toBe(1);
  });
  it("reduced motion: instant black, no boom, instant clear", () => {
    const c = createCrash(true, () => {});
    expect(c.cover).toBe(1);
    run(c, 300);
    expect(c.boom).toBe(0);
    expect(c.cover).toBe(1);
    run(c, CRASH.calm);
    expect(c.cover).toBe(0);
    expect(c.down()).toBe(false);
  });
});

describe("crash overlay", () => {
  afterEach(() => (document.body.innerHTML = ""));
  it("is an aria-hidden black veil that follows the cover and leaves nothing behind on release", () => {
    const o = createOverlay(true);
    const v = document.querySelector<HTMLElement>("[data-crash]")!;
    expect(v.getAttribute("aria-hidden")).toBe("true");
    o.set(1, "down");
    expect(v.style.opacity).toBe("1");
    o.set(0.5, "auto");
    expect(v.dataset.crash).toBe("auto");
    expect(document.body.textContent).toContain("Autopilot");
    o.release();
    expect(document.querySelector("[data-crash]")).toBeNull();
    expect(document.body.textContent).not.toContain("Autopilot");
  });
  it("eases out a black veil on release, then removes it", async () => {
    const o = createOverlay(false);
    o.set(1, "down");
    o.release();
    const v = document.querySelector<HTMLElement>("[data-crash]")!;
    expect(v.style.opacity).toBe("0");
    await new Promise((r) => setTimeout(r, 450));
    expect(document.querySelector("[data-crash]")).toBeNull();
  });
});
