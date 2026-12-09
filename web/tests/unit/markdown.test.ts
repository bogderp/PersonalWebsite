import { describe, expect, it } from "vitest";
import { renderMarkdown } from "../../src/lib/markdown";

describe("renderMarkdown", () => {
  it("renders paragraphs", () => expect(renderMarkdown("a\n\nb")).toBe("<p>a</p>\n<p>b</p>\n"));
  it("renders strong and links", () =>
    expect(renderMarkdown("**x** [y](https://example.com)")).toContain(
      '<strong>x</strong> <a href="https://example.com">y</a>',
    ));
  it("adds no heading ids", () => expect(renderMarkdown("## Hi")).toBe("<h2>Hi</h2>\n"));
});
