import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { siteSchema } from "../../src/content/schemas";
import { findContactLeaks, scanDist } from "../../scripts/contact-scan-lib.mjs";

describe("contact scan", () => {
  it("finds a planted address and a mailto", () =>
    expect(findContactLeaks('x <a href="mailto:someone@example.org">')).toEqual(["mailto:", "someone@example.org"]));
  it("ignores retina asset names and CSS at-rules", () =>
    expect(findContactLeaks("url(icon@2x.png) @media (x){}")).toEqual([]));
  it("scans html, js and json in dist and skips the resume", () => {
    const dist = mkdtempSync(join(tmpdir(), "dist-"));
    mkdirSync(join(dist, "_astro"));
    writeFileSync(join(dist, "index.html"), "<p>clean</p>");
    writeFileSync(join(dist, "_astro", "a.js"), 'const m="a@example.org"');
    writeFileSync(join(dist, "data.json"), '{"to":"b@example.com"}');
    writeFileSync(join(dist, "resume.pdf"), "c@example.org");
    const hits = scanDist(dist).map((h) => [h.file.replace(`${dist}/`, ""), h.hit]);
    expect(hits.sort()).toEqual([
      ["_astro/a.js", "a@example.org"],
      ["data.json", "b@example.com"],
    ]);
  });
  it("the site schema has no email field", () =>
    expect(Object.keys(siteSchema.shape.contact.shape).sort()).toEqual(["github", "linkedin"]));
});
