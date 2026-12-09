import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import AgentGraph from "../../src/components/scenes/AgentGraph.astro";
import CareerScene from "../../src/components/scenes/CareerScene.astro";
import SignalScene from "../../src/components/scenes/SignalScene.astro";
import StateScene from "../../src/components/scenes/StateScene.astro";

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const rows = [
  { company: "Acme Tools", title: "Engineer", start: "2018-05", end: "2021-02" },
  { company: "Acme Tools", title: "Senior engineer", start: "2021-03", end: null },
  { company: "Bolt Works", title: "Intern", start: "2016-06", end: "2017-08" },
  { company: "Example University Lab", title: "Assistant", start: "2014-09", end: "2016-05", kind: "student" as const },
];
const stages = ["Task", "Plan", "Fan out", "Review", "Merge", "Ship"].map((title, i) => ({
  id: `s${i + 1}`,
  title,
  body: `Body text for stage ${i + 1}.`,
}));

const all = () =>
  Promise.all([
    c.renderToString(SignalScene, { props: {} }),
    c.renderToString(StateScene, { props: {} }),
    c.renderToString(CareerScene, { props: { rows, now: "2026-12" } }),
    c.renderToString(AgentGraph, { props: { stages, variant: "compact" } }),
    c.renderToString(AgentGraph, { props: { stages, variant: "full", guardrail: "Hooks gate every merge." } }),
  ]);

describe("scene still frames", () => {
  it("signal scene is a decorative final frame", async () => {
    const html = await c.renderToString(SignalScene, { props: {} });
    expect(html).toMatch(/<figure[^>]*data-scene="signal"[^>]*data-frame="final"/);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/<path[^>]*d="M0,/);
    expect(html).toMatch(/<figure[^>]*class="[^"]*\bbleed\b/);
  });

  it("signal scene draws a sparser trace for small screens from the same data", async () => {
    const html = await c.renderToString(SignalScene, { props: {} });
    const dense = html.match(/<path[^>]*class="dense"[^>]*d="([^"]+)"|<path[^>]*d="([^"]+)"[^>]*class="dense"/);
    const sparse = html.match(/<path[^>]*class="sparse"[^>]*d="([^"]+)"|<path[^>]*d="([^"]+)"[^>]*class="sparse"/);
    expect(dense).not.toBeNull();
    expect(sparse).not.toBeNull();
    const pts = (m: RegExpMatchArray) => (m[1] ?? m[2]!).split("L").length;
    expect(pts(sparse!)).toBeLessThan(pts(dense!) / 2);
    expect(html.match(/<svg[^>]*aria-hidden="true"[^>]*class="trace"/g) ?? html.match(/<svg[^>]*class="trace"[^>]*aria-hidden="true"/g)).toHaveLength(1);
  });

  it("state scene labels every state in text", async () => {
    const html = await c.renderToString(StateScene, { props: {} });
    for (const l of ["Running", "Idle", "Down"]) expect(html).toContain(`>${l}<`);
    expect(html).toContain("A machine's current, read as running, idle or down.");
    expect(html).toMatch(/<figure[^>]*data-scene="state"/);
  });

  it("career scene links each company band to its about anchor", async () => {
    const html = await c.renderToString(CareerScene, { props: { rows, now: "2026-12" } });
    expect(html).toContain('href="/about#acme-tools"');
    expect(html).toContain('href="/about#bolt-works"');
    expect(html).not.toContain("Example University Lab");
    expect(html).toMatch(/Acme Tools, May 2018 to present/);
    expect(html).toMatch(/Bolt Works, Jun 2016 to Aug 2017/);
    expect(html).toMatch(/<figure[^>]*data-scene="career"/);
  });

  it("compact agent graph lists six stage titles without bodies", async () => {
    const html = await c.renderToString(AgentGraph, { props: { stages, variant: "compact" } });
    expect(html.match(/<li[\s>]/g)).toHaveLength(6);
    expect(html).not.toContain(stages[0]!.body);
    expect(html.match(/data-branch=/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toMatch(/<figure[^>]*data-scene="agents"/);
  });

  it("full agent graph adds bodies and the guardrail caption", async () => {
    const html = await c.renderToString(AgentGraph, {
      props: { stages, variant: "full", guardrail: "Hooks gate every merge." },
    });
    for (const s of stages) expect(html).toContain(s.body);
    expect(html).toMatch(/<figcaption[^>]*>\s*Hooks gate every merge\.\s*<\/figcaption>/);
  });

  it("no scene ships a script", async () => {
    for (const html of await all()) expect(html).not.toContain("<script");
  });
});
