import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import CareerScene from "../../src/components/scenes/CareerScene.astro";
import { careerBands, promoOffset } from "../../src/lib/timeline";

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const rows = [
  { company: "Acme Tools", title: "Engineer", start: "2018-05", end: "2021-02" },
  { company: "Acme Tools", title: "Senior engineer", start: "2021-03", end: null },
  { company: "Bolt Works", title: "Intern", start: "2016-06", end: "2017-08" },
  { company: "Cog Labs", title: "Engineer", start: "2022-01", end: null },
];
const now = "2026-12";
const render = (animate?: boolean) => c.renderToString(CareerScene, { props: { rows, now, ...(animate && { animate }) } });
const { bands } = careerBands(rows, { now });

describe("career scene markup", () => {
  it("narrow list has one row per band and a notch per promotion at promoOffset", async () => {
    const html = await render();
    const ol = html.match(/<ol[^>]*class="narrow[^>]*>[\s\S]*?<\/ol>/)![0];
    expect(ol.match(/<li/g)).toHaveLength(bands.length);
    const notches = [...ol.matchAll(/class="notch[^"]*"[^>]*style="left:([\d.]+)%"/g)].map((m) => Number(m[1]));
    const expected = bands.flatMap((b) => b.promotions.map((p) => promoOffset(p.frac, b)));
    expect(expected.length).toBeGreaterThan(0);
    expect(notches).toEqual(expected);
  });

  it("bands and fills carry data-order in start order and a matching --i", async () => {
    const html = await render();
    for (const cls of ["band", "fill"]) {
      const tags = [...html.matchAll(new RegExp(`<(?:a|span)[^>]*class="${cls}[ "][^>]*>`, "g"))].map((m) => m[0]);
      expect(tags).toHaveLength(bands.length);
      tags.forEach((t, i) => {
        expect(t).toContain(`data-order="${i}"`);
        expect(t).toContain(`--i:${i}`);
      });
    }
  });

  it("strip and narrow carry --n", async () => {
    const html = await render();
    expect(html).toMatch(new RegExp(`class="strip"[^>]*--n:${bands.length}`));
    expect(html).toMatch(new RegExp(`class="narrow"[^>]*--n:${bands.length}`));
  });

  it("animate toggles data-animate", async () => {
    expect(await render(true)).toMatch(/<figure[^>]*data-animate/);
    expect(await render()).not.toMatch(/data-animate/);
  });
});
