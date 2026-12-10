import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { flattenStory, posterKey } from "../../src/lib/story";
import type { Story } from "../../src/content/schemas";

const web = fileURLToPath(new URL("../../", import.meta.url));
const dir = `${web}public/posters`;
const sets = ["../content/example", "../content/real", "tests/fixtures/content/example", "tests/fixtures/content/real"];

describe("posters", () => {
  it.each(sets)("every beat in %s has a poster in both themes and formats", (set) => {
    const story = parse(readFileSync(`${web}${set}/story.yaml`, "utf8")) as Story;
    for (const b of flattenStory(story))
      for (const t of ["dark", "light"])
        for (const ext of ["avif", "webp"]) {
          const file = `${posterKey(b.beat)}-${t}.${ext}`;
          expect(existsSync(`${dir}/${file}`), file).toBe(true);
        }
  });

  it("keeps posters small", () => {
    const files = existsSync(dir) ? readdirSync(dir) : [];
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(statSync(`${dir}/${f}`).size, f).toBeLessThanOrEqual(120 * 1024);
  });
});
