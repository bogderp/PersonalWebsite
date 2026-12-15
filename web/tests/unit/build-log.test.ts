import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildLogSchema, type BuildLog } from "../../src/content/schemas";
import { lintBuildLog, usesFormation } from "../../src/lib/build-log";
import { readPrivate, resolveSpoilers } from "../../src/lib/spoiler-private";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const load = (p: string) => parse(readFileSync(`${repo}${p}`, "utf8"));
const sample = (): BuildLog => buildLogSchema.parse(load("content/example/build-log.yaml"));
const withIntro = (intro: string): BuildLog => ({ ...sample(), intro });
const raw = () => structuredClone(load("content/example/build-log.yaml"));

describe("build log content", () => {
  it.each(["content/example", "web/tests/fixtures/content/example"])("accepts the build log in %s", (dir) => {
    const log = buildLogSchema.parse(load(`${dir}/build-log.yaml`));
    expect(lintBuildLog(log)).toEqual([]);
    expect(log.stories.filter((s) => s.kind === "pivot").length).toBeGreaterThanOrEqual(2);
    expect(log.stories.filter((s) => s.kind === "caught").length).toBeGreaterThanOrEqual(2);
    expect(log.stages.length).toBe(9);
  });

  it.skipIf(!existsSync(`${repo}content/real/build-log.yaml`))("accepts the real build log and it lints clean", () => {
    const log = buildLogSchema.parse(resolveSpoilers(load("content/real/build-log.yaml"), readPrivate(`${repo}content/real`)));
    expect(lintBuildLog(log)).toEqual([]);
  });
});

describe("buildLogSchema", () => {
  it("defaults features and eggs to empty and rejects duplicate egg ids", () => {
    const r = raw();
    delete r.features;
    delete r.eggs;
    const parsed = buildLogSchema.parse(r);
    expect([parsed.features, parsed.eggs]).toEqual([[], []]);
    const dup = raw();
    dup.eggs[1].id = dup.eggs[0].id;
    expect(buildLogSchema.safeParse(dup).success).toBe(false);
  });
  it("rejects duplicate ids", () => {
    const r = raw();
    r.stages[1].id = r.stages[0].id;
    expect(buildLogSchema.safeParse(r).success).toBe(false);
  });
  it("rejects fewer than 4 and more than 10 figures", () => {
    const few = raw();
    few.figures = few.figures.slice(0, 3);
    expect(buildLogSchema.safeParse(few).success).toBe(false);
    const many = raw();
    many.figures = Array.from({ length: 11 }, (_, i) => ({ ...many.figures[0], id: `f-${i}` }));
    expect(buildLogSchema.safeParse(many).success).toBe(false);
  });
  it("rejects a negative value, a fractional value and a mailto href", () => {
    const neg = raw();
    neg.figures[0].value = -1;
    expect(buildLogSchema.safeParse(neg).success).toBe(false);
    const frac = raw();
    frac.figures[0].value = 1.5;
    expect(buildLogSchema.safeParse(frac).success).toBe(false);
    const mail = raw();
    mail.links[0].href = "mailto:a@example.org";
    expect(buildLogSchema.safeParse(mail).success).toBe(false);
  });
});

describe("lintBuildLog", () => {
  const cases: [string, string][] = [
    ["an email address", "Mail a@example.org"],
    ["mailto:", "Use mailto:someone please"],
    ["a #123 reference", "see #42"],
    ["an ABC-123 reference", "see ABC-123"],
    ["PR plus a number", "merged PR 7"],
    ["ticket plus a number", "closed ticket 12"],
    ["a hex run", "at a1b2c3d"],
    ["a .jsonl path", "read x.jsonl"],
    ["a .superpowers path", "under .superpowers/sdd"],
    ["a straight quoted span", 'he said "too plain"'],
    ["a curly quoted span", "he said “too plain”"],
  ];
  it.each(cases)("rejects %s", (_, text) => {
    const hits = lintBuildLog(withIntro(text));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatch(/^intro: /);
  });

  it("lints planted leaks", () => {
    const hits = lintBuildLog(withIntro('Mail a@example.org, see #42, ABC-123, PR 7, a1b2c3d, x.jsonl, .superpowers/sdd, "quoted", “curly”'));
    expect(hits).toHaveLength(9);
  });

  it("reports the path of nested fields", () => {
    const log = sample();
    log.stories[1]!.after = "see #9";
    expect(lintBuildLog(log)).toEqual([expect.stringMatching(/^stories\.1\.after: /)]);
  });

  it("does not flag ordinary copy", () => {
    expect(lintBuildLog(withIntro("Built in 3 days with 120 commits and 13 fix rounds."))).toEqual([]);
  });
});

describe("usesFormation", () => {
  it("finds a formation in any beat", () => {
    const story = { acts: [{ beats: [{ formation: "hello" }, { formation: "chicago" }] }] };
    expect(usesFormation(story, "chicago")).toBe(true);
    expect(usesFormation(story, "now")).toBe(false);
    expect(usesFormation(undefined, "chicago")).toBe(false);
  });
});
