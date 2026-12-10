import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import CareerScene from "../../src/components/scenes/CareerScene.astro";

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

describe("scene still frames", () => {
  it("career scene links each company band to its about anchor", async () => {
    const html = await c.renderToString(CareerScene, { props: { rows, now: "2026-12" } });
    expect(html).toContain('href="/about#acme-tools"');
    expect(html).toContain('href="/about#bolt-works"');
    expect(html).not.toContain("Example University Lab");
    expect(html).toMatch(/Acme Tools, May 2018 to present/);
    expect(html).toMatch(/Bolt Works, Jun 2016 to Aug 2017/);
    expect(html).toMatch(/<figure[^>]*data-scene="career"/);
  });

  it("no scene ships a script", async () => {
    const html = await c.renderToString(CareerScene, { props: { rows, now: "2026-12" } });
    expect(html).not.toContain("<script");
  });
});
