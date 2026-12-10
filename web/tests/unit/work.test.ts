import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import WorkFeature from "../../src/components/work/WorkFeature.astro";
import WorkVisual from "../../src/components/work/WorkVisual.astro";

// The container renders no scoped CSS, so style rules are read from the source.
const source = (file: string) => readFileSync(new URL(`../../src/components/work/${file}`, import.meta.url), "utf8");

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const visuals = ["briefing", "pairing", "machine-state", "pipeline"] as const;
const draw = (visual: (typeof visuals)[number], alt = "A drawing") =>
  c.renderToString(WorkVisual, { props: { visual, alt } });

const feature = {
  slug: "factory-briefing-agent",
  title: "Factory briefing agent",
  summary: "A short summary.",
  stack: ["Python", "TypeScript"],
  visual: "briefing" as const,
  alt: "A drawing",
};

describe("work visuals", () => {
  it.each(visuals)("draws the %s visual as a labelled image", async (visual) => {
    expect(await draw(visual)).toMatch(/<svg[^>]*role="img"[^>]*aria-label="A drawing"/);
  });

  it.each(visuals)("%s uses the shared viewBox and no script", async (visual) => {
    const html = await draw(visual);
    expect(html).toContain('viewBox="0 0 480 360"');
    expect(html).not.toContain("<script");
  });

  it("only the state visuals use andon colors", async () => {
    const andon = /andon|#2e9e5b|#e0a21b|#d64541/i;
    for (const v of ["briefing", "pipeline"] as const) expect(await draw(v)).not.toMatch(andon);
    for (const v of ["pairing", "machine-state"] as const) expect(await draw(v)).toMatch(andon);
  });

  it.each([["briefing", 4], ["pairing", 4], ["machine-state", 4], ["pipeline", 5]] as const)(
    "%s has steps 1 to %i",
    async (visual, n) => {
      const steps = [...(await draw(visual)).matchAll(/data-step="(\d+)"/g)].map((m) => +m[1]!);
      expect(new Set(steps)).toEqual(new Set(Array.from({ length: n }, (_, i) => i + 1)));
    },
  );

  it("crossfades the machine lamp from amber to green", async () => {
    const html = await draw("machine-state");
    const out = [...html.matchAll(/<circle[^>]*data-step-out="4"[^>]*>/g)];
    expect(out).toHaveLength(1);
    expect(out[0]![0]).toContain('fill="var(--color-amber)"');
    expect(out[0]![0]).toContain('class="lamp-amber');
    expect(source("visuals/MachineState.astro")).toMatch(/\.lamp-amber\s*\{\s*opacity:\s*0/);
    expect(html).toMatch(/<g[^>]*data-step="4"[^>]*>\s*<circle[^>]*fill="var\(--color-andon-green\)"/);
  });

  it("flags amber and red outside the state visuals", async () => {
    for (const v of ["briefing", "pipeline"] as const)
      expect(await draw(v)).not.toMatch(/andon|amber|red|#2e9e5b|#e0a21b|#d64541/i);
  });

  it("keeps strokes at 2px at any width", async () => {
    expect(source("WorkVisual.astro")).toMatch(/vector-effect:\s*non-scaling-stroke/);
  });

  it("machine state is deterministic", async () => {
    expect(await draw("machine-state")).toBe(await draw("machine-state"));
  });
});

describe("WorkFeature", () => {
  it("links its title to the work page", async () => {
    const html = await c.renderToString(WorkFeature, { props: feature });
    expect(html).toMatch(/<h3[^>]*>\s*<a href="\/work\/factory-briefing-agent"[^>]*>/);
  });

  it("shows the summary and the stack joined by commas", async () => {
    const html = await c.renderToString(WorkFeature, { props: feature });
    expect(html).toContain("A short summary.");
    expect(html).toContain("Python, TypeScript");
  });

  it("draws the visual with the given alt text", async () => {
    const html = await c.renderToString(WorkFeature, { props: feature });
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="A drawing"/);
  });
});
