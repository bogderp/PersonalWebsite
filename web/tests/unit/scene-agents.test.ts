import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import AgentGraph from "../../src/components/scenes/AgentGraph.astro";

const stages = ["Task", "Plan", "Fan out", "Review", "Merge", "Ship"].map((title, i) => ({
  id: `s${i + 1}`,
  title,
  body: `Body ${i + 1}.`,
}));

let html: string;
beforeAll(async () => {
  const c = await AstroContainer.create();
  html = await c.renderToString(AgentGraph, { props: { stages, variant: "full", guardrail: "Gate.", animate: true } });
});

const tags = (name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => m[0]);
const stageOfTag = (t: string) => Number(/data-stage="(\d)"/.exec(t)?.[1]);
const inRange = (t: string) => {
  const n = stageOfTag(t);
  return n >= 1 && n <= 6;
};

describe("agent graph staging", () => {
  it("stamps every graph circle with a stage from 1 to 6", () => {
    const circles = tags("circle");
    expect(circles.length).toBeGreaterThan(0);
    expect(circles.filter((t) => !inRange(t))).toEqual([]);
  });
  it("stamps branch paths with a stage and each trunk with stage 1", () => {
    const paths = tags("path");
    const branches = paths.filter((p) => p.includes("data-branch"));
    expect(branches).toHaveLength(6);
    expect(branches.filter((t) => !inRange(t))).toEqual([]);
    const trunks = paths.filter((p) => !p.includes("data-branch"));
    expect(trunks).toHaveLength(2);
    for (const t of trunks) expect(stageOfTag(t)).toBe(1);
  });
  it("numbers six stage items in order", () => {
    expect([...html.matchAll(/<li\b[^>]*>/g)].map((m) => stageOfTag(m[0]))).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("gives each item one hidden motion-only indicator", () => {
    const spans = tags("span").filter((t) => t.includes("indicator"));
    expect(spans).toHaveLength(6);
    for (const t of spans) {
      expect(t).toContain("aria-hidden");
      expect(t).toContain("data-motion-only");
    }
  });
  it("never styles stage text", () => {
    expect(tags("h3").concat(tags("p")).filter((t) => t.includes("style="))).toEqual([]);
  });
});
