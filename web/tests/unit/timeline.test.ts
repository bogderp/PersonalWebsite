import { describe, expect, it } from "vitest";
import type { Experience } from "../../src/content/schemas";
import { careerBands, groupAnchors, promoOffset } from "../../src/lib/timeline";

const rows = [
  { id: "r1", kind: "role" as const, company: "Globex", title: "Lead", start: "2022-01", end: null },
  { id: "r0", kind: "role" as const, company: "Acme", title: "Engineer", start: "2018-05", end: "2020-05" },
  { company: "Acme", title: "Senior engineer", start: "2020-06", end: "2021-12" },
  { company: "State University", title: "Student", start: "2014-09", end: "2018-04", kind: "student" as const },
];
const now = "2026-12";

describe("careerBands", () => {
  it("groups consecutive rows of a company into one band with promotion ticks", () => {
    const { bands } = careerBands(rows, { now });
    expect(bands).toHaveLength(2);
    expect(bands[0]!).toMatchObject({ company: "Acme", slug: "acme", start: "2018-05", end: "2021-12", titles: ["Engineer", "Senior engineer"] });
    expect(bands[0]!.promotions).toHaveLength(1);
    expect(bands[0]!.promotions[0]).toMatchObject({ month: "2020-06", title: "Senior engineer" });
    expect(bands[0]!.promotions[0]!.frac).toBeGreaterThan(bands[0]!.startFrac);
    expect(bands[0]!.promotions[0]!.frac).toBeLessThan(bands[0]!.endFrac);
  });
  it("leaves student rows off the scene", () =>
    expect(careerBands(rows, { now }).bands.map(b => b.company)).not.toContain("State University"));
  it("ends a current role at now", () => {
    const g = careerBands(rows, { now }).bands.at(-1)!;
    expect(g.company).toBe("Globex");
    expect(g.end).toBe("2026-12");
    expect(g.endFrac).toBe(1);
  });
  it("starts the axis in January of the first year", () => {
    const { bands } = careerBands(rows, { now });
    expect(bands[0]!.startFrac).toBeCloseTo(4 / 107);
  });
  it("lists one year tick per January within the axis", () => {
    const { years } = careerBands(rows, { now });
    expect(years.map(y => y.year)).toEqual([2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    expect(years[0]!.frac).toBe(0);
    years.forEach((y, i) => {
      expect(y.frac).toBeGreaterThanOrEqual(0);
      expect(y.frac).toBeLessThanOrEqual(1);
      if (i) expect(y.frac).toBeGreaterThan(years[i - 1]!.frac);
    });
  });
  it("splits a company left and rejoined into two bands", () => {
    const r = [
      { id: "r0", kind: "role" as const, company: "Acme", title: "Engineer", start: "2018-01", end: "2019-12" },
      { company: "Globex", title: "Engineer", start: "2020-01", end: "2021-12" },
      { id: "r2", kind: "role" as const, company: "Acme", title: "Principal", start: "2022-01", end: null },
    ];
    const { bands } = careerBands(r, { now });
    expect(bands.map(b => b.slug)).toEqual(["acme", "globex", "acme-2"]);
  });
});

describe("groupAnchors", () => {
  const twoStints: Experience[] = [
    { id: "r0", kind: "role" as const, company: "Acme", title: "Engineer", start: "2016-01", end: "2018-01", location: "Chicago, IL" },
    { id: "r1", kind: "role" as const, company: "Globex", title: "Lead", start: "2018-06", end: "2021-01", location: "Chicago, IL" },
    { id: "r2", kind: "role" as const, company: "Acme", title: "Principal", start: "2021-06", end: null, location: "Chicago, IL" },
  ];
  it("gives every career band slug a matching about id, even for a rejoined company", () => {
    const slugs = careerBands(twoStints, { now }).bands.map((b) => b.slug);
    expect(slugs).toEqual(["acme", "globex", "acme-2"]);
    const ids = groupAnchors(twoStints, { now }).flatMap((g) => [g.id, ...Object.values(g.roleIds)]);
    for (const s of slugs) expect(ids).toContain(s);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("promoOffset and a one-month axis", () => {
  it("places a promotion as a percent of its band", () => expect(promoOffset(0.5, { startFrac: 0.25, endFrac: 0.75 })).toBe(50));
  it("puts a promotion at 0 on a zero-width band", () => expect(promoOffset(0.4, { startFrac: 0.4, endFrac: 0.4 })).toBe(0));
  it("survives now in January of the first year", () => {
    const { bands, years } = careerBands([{ company: "Acme", title: "Engineer", start: "2026-01", end: null }], { now: "2026-01" });
    for (const n of [bands[0]!.startFrac, bands[0]!.endFrac, ...years.map((y) => y.frac)]) expect(Number.isFinite(n)).toBe(true);
  });
});
