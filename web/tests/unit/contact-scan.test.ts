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
  it("catches uppercase MAILTO and tel links", () => {
    expect(findContactLeaks('<a href="MAILTO:a@example.org">')).toContain("mailto:");
    expect(findContactLeaks('<a href="tel:+15550100">')).toEqual(["tel:"]);
  });
  it("catches encoded addresses", () => {
    expect(findContactLeaks("a&#64;example.org")).toEqual(["a@example.org"]);
    expect(findContactLeaks("a&#x40;example.org")).toEqual(["a@example.org"]);
    expect(findContactLeaks("a&commat;example.org")).toEqual(["a@example.org"]);
    expect(findContactLeaks("a%40example.org")).toEqual(["a@example.org"]);
    expect(findContactLeaks("a\\u0040example.org")).toEqual(["a@example.org"]);
  });
  it("does not flag plain prose", () =>
    expect(findContactLeaks("Email me through the form. Hotel: tel aviv. Call 12 times.")).toEqual([]));
  it("flags an address that ends in an asset-like label", () =>
    expect(findContactLeaks("a@example.css b@host.png")).toEqual(["a@example.css", "b@host.png"]));
  it("scans svg, xml, txt and webmanifest, case-insensitively, and skips binaries", () => {
    const dist = mkdtempSync(join(tmpdir(), "dist-"));
    for (const f of ["a.SVG", "b.xml", "c.txt", "d.webmanifest", "e.map"]) writeFileSync(join(dist, f), "a@example.org");
    writeFileSync(join(dist, "f.woff2"), "a@example.org");
    expect(scanDist(dist).map((h) => h.file.replace(`${dist}/`, "")).sort()).toEqual([
      "a.SVG", "b.xml", "c.txt", "d.webmanifest", "e.map",
    ]);
  });
  it("throws on a missing dist", () => expect(() => scanDist("/nonexistent-dist-t9")).toThrow());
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
