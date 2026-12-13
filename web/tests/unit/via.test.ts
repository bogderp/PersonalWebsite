import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";
import { viaOf, viaStage } from "../../src/particles/via";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const raw = (p: string) => parse(readFileSync(`${repo}${p}`, "utf8"));

describe("via waypoint", () => {
  it.each(["content/example/story.yaml", "web/tests/fixtures/content/example/story.yaml"])("%s passes through helix only into the act that sets it", (p) => {
    const s = storySchema.parse(raw(p));
    const beats = flattenStory(s).map((b) => ({ index: b.index, act: b.actIndex }));
    const actVia = s.acts.map((a) => a.via);
    const target = actVia.indexOf("helix");
    expect(target).toBeGreaterThan(0);
    const hits = beats.slice(0, -1).filter((b, i) => viaOf(b, beats[i + 1]!, actVia) !== null);
    expect(hits).toEqual([beats.filter((b) => b.act < target).at(-1)]);
  });

  it("reads the same scrolling back and ignores a pair inside one act", () => {
    const a = { act: 1, index: 3 };
    expect(viaOf({ act: 2, index: 4 }, a, [undefined, undefined, "helix"])).toBe("helix");
    expect(viaOf(a, { act: 1, index: 4 }, [undefined, "helix"])).toBeNull();
  });

  it("rejects an unknown via formation", () => {
    const s = raw("content/example/story.yaml");
    s.acts[2].via = "teapot";
    expect(storySchema.safeParse(s).success).toBe(false);
  });

  it("fills the waypoint on B, then A, with a hold between", () => {
    expect(viaStage(0)).toEqual({ side: "B", m: 0 });
    expect(viaStage(0.35).side).toBe("B");
    expect(viaStage(0.35).m).toBeCloseTo(0.97, 1);
    for (const g of [0.4, 0.5, 0.6]) expect(viaStage(g)).toEqual({ side: "A", m: 0 });
    expect(viaStage(1)).toEqual({ side: "A", m: 1 });
  });
});
