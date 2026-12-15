import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildLogSchema } from "../../src/content/schemas";
import { collectSpans, renderSpoilerMarkdown, spanId, splitSpans, stripSpans } from "../../src/lib/inline-spoilers";

describe("splitSpans", () => {
  it("cuts one balanced span out of a sentence", () => {
    const r = splitSpans("The !!sp video game controller sp!! has a secret.", "x");
    expect(r.spans).toEqual(["video game controller"]);
    expect(r.text).not.toContain("controller");
    expect(r.text.startsWith("The ")).toBe(true);
  });

  it("keeps several spans in one paragraph, in order", () => {
    const r = splitSpans("a !!sp one sp!! b !!sp two words sp!! c", "x");
    expect(r.spans).toEqual(["one", "two words"]);
  });

  it.each([
    ["a !!sp never closed", /never closed/],
    ["closes sp!! first", /never opened/],
    ["a !!sp outer !!sp inner sp!! sp!!", /nested/],
    ["a !!sp   sp!! b", /empty/],
    ["a !!sp one\n\ntwo sp!! b", /paragraph/],
  ])("rejects %j", (src, msg) => {
    expect(() => splitSpans(src, 'record "r1"')).toThrow(msg);
    expect(() => splitSpans(src, 'record "r1"')).toThrow(/record "r1"/);
  });
});

describe("rendering", () => {
  it("never leaves a marker or the hidden words in the HTML", () => {
    const html = renderSpoilerMarkdown("Plain !!sp secret words sp!! tail.\n\nSecond !!sp more sp!!.", "r.body", "r");
    expect(html).not.toMatch(/!!sp|sp!!/);
    expect(html).not.toContain("secret");
    expect(html).not.toContain("more");
    expect(html.match(/data-isp=/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Spoiler, activate to reveal"');
  });

  it("gives ids that do not repeat across positions and carry no words", () => {
    expect(spanId("a.body", 0)).not.toBe(spanId("a.body", 1));
    expect(spanId("a.body", 0)).not.toBe(spanId("b.body", 0));
    expect(spanId("a.body", 0)).toMatch(/^s[0-9a-f]{10}$/);
  });

  it("strips spans from text that must not carry them", () => {
    expect(stripSpans("Hello !!sp world sp!! there")).toBe("Hello … there");
  });

  it("collects every span of the intro and records under the ids the page uses", () => {
    const spans = collectSpans({
      intro: "I !!sp one sp!!",
      records: [{ id: "r1", title: "T !!sp t sp!!", body: "b !!sp **bold** sp!!", receipts: [] }],
    });
    expect(spans.map((s) => s.id)).toEqual([spanId("intro", 0), spanId("r1.title", 0), spanId("r1.body", 0)]);
    expect(spans[2]!.html).toContain("<strong>bold</strong>");
  });
});

describe("build log schema", () => {
  const base = parse(readFileSync(new URL("../fixtures/content/example/build-log.yaml", import.meta.url), "utf8"));
  it("accepts the fixture and names the record when a marker is unbalanced", () => {
    expect(buildLogSchema.safeParse(base).success).toBe(true);
    const r = buildLogSchema.safeParse({ ...base, records: [{ id: "engine", title: "T", body: "a !!sp b" }] });
    expect(JSON.stringify(r.error?.issues)).toContain('record \\"engine\\" body');
  });
});
