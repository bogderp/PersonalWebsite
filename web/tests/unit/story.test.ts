import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { FORMATIONS, FORMATION_IDS } from "../../src/particles/ids";
import { storySchema, type Beat, type Story } from "../../src/content/schemas";
import { ABOUT_SECTIONS } from "../../src/lib/about";
import {
  beatAnchor,
  buildKey,
  checkMoreLinks,
  contrast,
  flattenStory,
  pairStyle,
  posterKey,
} from "../../src/lib/story";
import { THEME } from "../../src/lib/theme";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const path = (p: string) => `${repo}${p}`;
const load = (p: string) => parse(readFileSync(path(p), "utf8"));
const fixture = (): Story => storySchema.parse(load("web/tests/fixtures/content/example/story.yaml"));

const base = () => structuredClone(load("web/tests/fixtures/content/example/story.yaml"));
const withBeat = (patch: Record<string, unknown>) => {
  const s = base();
  Object.assign(s.acts[0].beats[0], patch);
  return s;
};
const withMore = (href: string): Story => {
  const s = base();
  s.acts[0].beats[0].more = { href, label: "More" };
  return storySchema.parse(s);
};
const routes = { work: ["first-case-study", "second-case-study"], about: ABOUT_SECTIONS };

describe("story schema", () => {
  it("accepts the example story", () =>
    expect(storySchema.safeParse(load("content/example/story.yaml")).success).toBe(true));

  it("accepts a 12-act fixture with a 6-beat act", () => {
    const s = fixture();
    expect(s.acts).toHaveLength(12);
    expect(Math.max(...s.acts.map((a) => a.beats.length))).toBe(6);
    expect(flattenStory(s)).toHaveLength(s.acts.reduce((n, a) => n + a.beats.length, 0));
  });

  it("accepts the 2-act real fixture", () => {
    const s = storySchema.parse(load("web/tests/fixtures/content/real/story.yaml"));
    expect(s.acts).toHaveLength(2);
    expect(s.accent).toBe(s.acts[1]!.id);
  });

  it("rejects an unknown formation id", () => {
    const r = storySchema.safeParse(withBeat({ formation: "teapot" }));
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path.join(".") === "acts.0.beats.0.formation")).toBe(true);
  });

  it("rejects a camera the formation does not offer", () => {
    const r = storySchema.safeParse(withBeat({ formation: "helix", camera: "fountain" }));
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path.join(".") === "acts.0.beats.0.camera")).toBe(true);
  });

  it("accepts a camera the formation offers", () =>
    expect(storySchema.safeParse(withBeat({ formation: "chicago", camera: "skyline" })).success).toBe(true));

  it("rejects duplicate act ids and an accent that names no act", () => {
    const dup = base();
    dup.acts[1].id = dup.acts[0].id;
    expect(storySchema.safeParse(dup).success).toBe(false);
    const accent = base();
    accent.accent = "nowhere";
    expect(storySchema.safeParse(accent).success).toBe(false);
  });

  it("rejects duplicate beat ids within an act", () => {
    const s = base();
    s.acts[4].beats[1].id = s.acts[4].beats[0].id;
    expect(storySchema.safeParse(s).success).toBe(false);
  });

  it("rejects a light c1 below 4.5:1 on the light ground", () => {
    const s = base();
    s.acts[0].colors.light = ["#ffb547", s.acts[0].colors.light[1]];
    expect(storySchema.safeParse(s).success).toBe(false);
  });

  it("rejects a dark c2 below 3:1 on the dark ground", () => {
    const s = base();
    s.acts[0].colors.dark = [s.acts[0].colors.dark[0], "#101018"];
    expect(storySchema.safeParse(s).success).toBe(false);
  });

  it("rejects focus on a formation without it and focus past its max", () => {
    expect(storySchema.safeParse(withBeat({ formation: "helix", focus: 1 })).success).toBe(false);
    expect(storySchema.safeParse(withBeat({ formation: "pillars", focus: 4 })).success).toBe(false);
    expect(storySchema.safeParse(withBeat({ formation: "pillars", focus: 3 })).success).toBe(true);
  });

  it("accepts a more-link and rejects an empty label", () => {
    expect(storySchema.safeParse(withBeat({ more: { href: "/agents", label: "How it works" } })).success).toBe(true);
    expect(storySchema.safeParse(withBeat({ more: { href: "/agents", label: "" } })).success).toBe(false);
  });
});

describe("story helpers", () => {
  it("numbers acts from 00 and anchors the first beat on the act id", () => {
    const f = flattenStory(storySchema.parse(load("content/example/story.yaml")));
    expect(f[0]).toMatchObject({ number: "00", anchor: "hello" });
    expect(f[1]!.anchor).toBe("hello-roots");
  });

  it("keys posters by formation, camera and focus", () => {
    expect(posterKey({ formation: "chicago", camera: "fountain" } as Beat)).toBe("chicago--fountain");
    expect(posterKey({ formation: "agent-paths", focus: 3 } as Beat)).toBe("agent-paths--f3");
    expect(posterKey({ formation: "name" } as Beat)).toBe("name");
  });

  it("builds by formation and focus only", () => {
    expect(buildKey({ formation: "chicago", camera: "fountain" } as Beat)).toBe("chicago");
    expect(buildKey({ formation: "pillars", focus: 2 } as Beat)).toBe("pillars--f2");
  });

  it("anchors non-first beats as act-beat", () => {
    const s = fixture();
    expect(beatAnchor(s.acts[0]!, s.acts[0]!.beats[0]!)).toBe(s.acts[0]!.id);
  });

  it("flags more-links that do not resolve", () => {
    expect(checkMoreLinks(fixture(), routes)).toEqual([]);
    expect(checkMoreLinks(withMore("/work/nope"), { work: [], about: ABOUT_SECTIONS })).toEqual([
      "act-01/b1: /work/nope does not resolve",
    ]);
    expect(checkMoreLinks(withMore("/about#nope"), routes)).toHaveLength(1);
    expect(checkMoreLinks(withMore("#act-99"), routes)).toHaveLength(1);
    expect(checkMoreLinks(withMore("/nowhere"), routes)).toHaveLength(1);
    expect(checkMoreLinks(withMore("https://example.com"), routes)).toEqual([]);
    expect(checkMoreLinks(withMore("/agents"), routes)).toEqual([]);
  });

  it("computes WCAG contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrast("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });

  it("writes the four pair custom properties", () => {
    expect(pairStyle({ dark: ["#111111", "#222222"], light: ["#333333", "#444444"] })).toBe(
      "--c1-dark:#111111;--c2-dark:#222222;--c1-light:#333333;--c2-light:#444444",
    );
  });

  it("exposes theme grounds", () => {
    expect(THEME.dark.ground).toBe("#08080c");
    expect(THEME.light.ground).toBe("#f5f3ee");
  });

  it("lists every formation id", () => expect(FORMATION_IDS).toEqual(Object.keys(FORMATIONS)));
});

describe("example story structure", () => {
  const table: Record<string, [string, string, string?, number?][]> = {
    hello: [["name", "name"], ["roots", "roots"]],
    msu: [["genome", "helix"], ["research", "helix-unwind"]],
    recruiting: [["connecting", "network"], ["scale", "network-web"]],
    creators: [["content", "mosaic"], ["campaigns", "mosaic-streams"]],
    "off-the-clock": [["games", "games"], ["snowboarding", "snowboard"], ["music", "music"]],
    chicago: [["lake", "chicago"], ["fountain", "chicago", "fountain"], ["hello", "chicago", "skyline"]],
  };

  it("example story uses the v1 structure", () => {
    const s = storySchema.parse(load("content/example/story.yaml"));
    expect(s.accent).toBe("now");
    expect(s.acts.map((a) => a.id)).toEqual([
      "hello", "msu", "recruiting", "creators", "now", "how-i-work", "off-the-clock", "chicago",
    ]);
    for (const [id, beats] of Object.entries(table)) {
      const act = s.acts.find((a) => a.id === id)!;
      expect(act.beats.map((b) => [b.id, b.formation, b.camera])).toEqual(
        beats.map(([bid, f, c]) => [bid, f, c]),
      );
    }
    const get = (a: string, b: string) => s.acts.find((x) => x.id === a)!.beats.find((x) => x.id === b)!;
    expect(s.acts[1]!.beats.map((b) => b.more?.href)).toEqual(["/about#education", "/about#experience"]);
    expect(s.acts[2]!.beats.every((b) => b.more?.href === "/work/self-serve-install")).toBe(true);
    expect(s.acts[3]!.beats.every((b) => b.more?.href === "/work/factory-briefing-agent")).toBe(true);
    expect(get("now", "built")).toMatchObject({ formation: "agent-paths", more: { href: "/agents" } });
    expect(get("now", "built").focus).toBeUndefined();
    expect(get("now", "agents")).toMatchObject({ formation: "agents" });
    expect(get("now", "ask")).toMatchObject({ formation: "agents", camera: "ask", action: "ask" });
    expect(get("chicago", "hello").action).toBe("contact");
    expect(s.acts.map((a) => a.colors.dark)).toEqual([
      ["#ff7a59", "#8a6bff"], ["#2ee6a8", "#3aa8ff"], ["#ffb547", "#5d6bff"], ["#ff4f9a", "#ffa04a"],
      ["#36e0ff", "#9c6bff"], ["#ff8fb0", "#5ce1a6"], ["#b8f35a", "#ff6bd6"], ["#ffc46b", "#4a6cff"],
    ]);
  });

  it("example more-links resolve against the example set", () => {
    const s = storySchema.parse(load("content/example/story.yaml"));
    expect(checkMoreLinks(s, { work: ["self-serve-install", "factory-briefing-agent"], about: ABOUT_SECTIONS })).toEqual([]);
  });

  it.each(["example", "real"])("the %s now act walks the stages in order and how-i-work every pillar", (set) => {
    const file = `content/${set}/story.yaml`;
    if (!existsSync(path(file))) return; // real: story arrives in Task 5
    const s = storySchema.parse(load(file));
    const agents = load(`content/${set}/agents.yaml`) as { stages: { id: string }[] };
    const site = load(`content/${set}/site.yaml`) as { pillars: { id: string }[] };
    const now = s.acts.find((a) => a.id === "now")!;
    const stages = now.beats.filter((b) => b.formation === "agent-paths" && b.focus);
    const focus = stages.map((b) => b.focus!);
    expect(focus.length).toBeGreaterThan(0);
    expect(focus).toEqual([...focus].sort((a, b) => a - b));
    expect(Math.max(...focus)).toBeLessThanOrEqual(agents.stages.length);
    const how = s.acts.find((a) => a.id === "how-i-work")!;
    expect(how.beats.map((b) => b.id)).toEqual(site.pillars.map((p) => p.id));
    expect(how.beats.map((b) => b.focus)).toEqual(site.pillars.map((_, i) => i + 1));
    expect(how.beats.every((b) => b.formation === "pillars")).toBe(true);
  });
});
