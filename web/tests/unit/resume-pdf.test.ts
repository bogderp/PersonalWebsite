import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { copyResume } from "../../src/integrations/resume-pdf";

function setup(withPdf: boolean) {
  const root = mkdtempSync(join(tmpdir(), "resume-"));
  const set = join(root, "set");
  const dist = join(root, "dist");
  mkdirSync(set);
  mkdirSync(dist);
  if (withPdf) writeFileSync(join(set, "resume.pdf"), "%PDF-1.7 fake");
  return { set, dist, distUrl: pathToFileURL(`${dist}/`) };
}

describe("copyResume", () => {
  it("copies resume.pdf into dist when the set has one", () => {
    const { set, dist, distUrl } = setup(true);
    const logger = { warn: vi.fn() };
    copyResume(set, distUrl, logger);
    expect(readFileSync(join(dist, "resume.pdf"), "utf8")).toBe("%PDF-1.7 fake");
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it("warns and copies nothing when the set has none", () => {
    const { set, dist, distUrl } = setup(false);
    const logger = { warn: vi.fn() };
    copyResume(set, distUrl, logger);
    expect(existsSync(join(dist, "resume.pdf"))).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("resume.pdf is missing"));
  });
});
