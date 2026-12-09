import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import WorkFeature from "../../src/components/work/WorkFeature.astro";
import WorkVisual from "../../src/components/work/WorkVisual.astro";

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
