import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const name = (parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as { name: string }).name;

function render(page: string | null) {
  const dist = mkdtempSync(join(tmpdir(), "resume-dist-"));
  if (page !== null) {
    mkdirSync(join(dist, "print", "resume"), { recursive: true });
    writeFileSync(join(dist, "print", "resume", "index.html"), page);
  }
  return spawnSync("node", ["scripts/render-resume.mjs"], {
    env: { ...process.env, DIST_DIR: dist },
    encoding: "utf8",
  });
}

describe("render-resume.mjs", () => {
  it("exits 1 when /print/resume is missing", () => {
    const r = render(null);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("returned 404");
  }, 60_000);

  it("exits 1 when the page lacks the owner's name", () => {
    const r = render("<!doctype html><body><p>Something else</p></body>");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("does not contain");
  }, 60_000);

  it("exits 1 when a link carries a phone number", () => {
    const r = render(`<!doctype html><body><h1>${name}</h1><a href="tel:+13125550187">call</a></body>`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("private data");
  }, 60_000);
});
