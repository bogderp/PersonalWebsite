import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import StateScene from "../../src/components/scenes/StateScene.astro";
import { stateSegments, stepPath } from "../../src/lib/signal";

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});
const render = (props: Record<string, unknown> = {}) => c.renderToString(StateScene, { props });
const segs = stateSegments({ seed: 7, count: 24 });
const paths = (html: string) => [...html.matchAll(/<path\b[^>]*>/g)].map((m) => m[0]);
const source = readFileSync(new URL("../../src/components/scenes/StateScene.astro", import.meta.url), "utf8");
const rule = (sel: string) => source.match(new RegExp(`\\n  ${sel}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

describe("state scene", () => {
  it("carries the hero's noise, tapered to the midline, for the morph", async () => {
    const html = await render();
    const noise = paths(html).find((p) => /class="[^"]*\bnoise\b/.test(p))!;
    const d = noise.match(/\bd="([^"]+)"/)![1]!;
    expect(d.startsWith("M0,60 ")).toBe(true);
    expect(d.endsWith(" L1600,60")).toBe(true);
    expect(noise).toMatch(/data-motion-only/);
    expect(html).toMatch(/<path[^>]*class="[^"]*\bstep\b/);
  });

  it("keeps one step path in the trace", async () => {
    const html = await render();
    const trace = html.match(/<svg[^>]*class="[^"]*\btrace\b[\s\S]*?<\/svg>/)![0];
    const kept = paths(trace).filter((p) => !p.includes("data-motion-only"));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain(`d="${stepPath(segs, { width: 1600, height: 120 })}"`);
  });

  it("renders one strip span per segment in order", async () => {
    const html = await render();
    const strip = html.match(/<div[^>]*class="[^"]*\bstrip\b[\s\S]*?<\/div>/)![0];
    const classes = [...strip.matchAll(/<span[^>]*class="([^"]+)"/g)].map((m) => m[1]!.split(/\s+/)[0]);
    expect(classes).toEqual(segs.map((s) => s.state));
  });

  it("marks the root animatable only when asked", async () => {
    expect(await render({ animate: true })).toMatch(/<figure[^>]*data-animate/);
    expect(await render()).not.toMatch(/data-animate/);
  });

  it("keeps the legend clear of the bleed", () => {
    expect(rule("\\.legend")).toMatch(/padding-right:\s*var\(--gutter\)/);
    expect(rule("\\.state")).not.toMatch(/margin-left/);
  });
});
