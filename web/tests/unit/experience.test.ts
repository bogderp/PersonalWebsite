import { describe, expect, it } from "vitest";
import { groupByCompany } from "../../src/lib/experience";

const row = (company: string, title: string, start: string, end: string | null, summary?: string) => ({
  id: `${company}-${title}`.toLowerCase().replace(/\W+/g, "-"),
  company,
  title,
  start,
  end,
  location: `${company} town`,
  kind: "role" as const,
  summary,
});

describe("groupByCompany", () => {
  it("groups consecutive same-company rows, newest role first", () => {
    const g = groupByCompany([
      row("A", "Junior", "2018-01", "2019-12"),
      row("A", "Senior", "2020-01", null),
      row("B", "Intern", "2016-01", "2016-08"),
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]!.roles.map((r) => r.title)).toEqual(["Senior", "Junior"]);
  });
  it("orders companies newest first", () => {
    const g = groupByCompany([row("Old", "x", "2010-01", "2011-01"), row("New", "y", "2020-01", null)]);
    expect(g.map((c) => c.company)).toEqual(["New", "Old"]);
  });
  it("keeps each role's summary", () => {
    const g = groupByCompany([row("A", "x", "2020-01", null, "Did things"), row("A", "w", "2018-01", "2019-12")]);
    expect(g[0]!.roles.map((r) => r.summary)).toEqual(["Did things", undefined]);
  });
  it("yields two groups when a company is left and rejoined", () => {
    const g = groupByCompany([
      row("A", "one", "2015-01", "2016-01"),
      row("B", "mid", "2016-02", "2018-01"),
      row("A", "two", "2018-02", null),
    ]);
    expect(g.map((c) => c.company)).toEqual(["A", "B", "A"]);
  });
  it("takes the location from the newest role", () => {
    const g = groupByCompany([row("A", "old", "2015-01", "2016-01"), row("A", "new", "2016-02", null)]);
    expect(g[0]!.location).toBe("A town");
  });
});
