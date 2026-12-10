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

  it.each(visuals)("%s is static: no step, scene or animate hooks", async (visual) => {
    expect(await draw(visual)).not.toMatch(/data-step|data-scene|data-animate/);
  });

  it.each(visuals)("%s carries no retired industrial colors", async (visual) => {
    expect(await draw(visual)).not.toMatch(/andon|amber|\bred\b|signal-blue|#2e9e5b|#e0a21b|#d64541/i);
  });

  it.each(visuals)("%s paints with the accent pair", async (visual) => {
    const html = await draw(visual);
    expect(html).toContain("var(--c1)");
    expect(html).toContain("var(--c2)");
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
