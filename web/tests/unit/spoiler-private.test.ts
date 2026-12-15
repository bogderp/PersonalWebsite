import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildLogSchema } from "../../src/content/schemas";
import { NOT_AVAILABLE, resolveSpoilers, splitSpoilers } from "../../src/lib/spoiler-private";

const real = resolve(__dirname, "../../../content/real/build-log.yaml");

const full = `intro: |
  Hello !!sp secret words sp!! and !!sp two
  lines sp!! end.
eggs:
  - id: e-1
    feat: |
      What it is.
    body: |
      How to find it.
links: []
`;

describe("committed real build log", () => {
  it.skipIf(!existsSync(real))("holds only id markers and egg ids, never censored text", () => {
    const src = readFileSync(real, "utf8");
    expect(src).not.toMatch(/!!sp(?!:[\w-]+ sp!!)/);
    for (const e of (parse(src) as { eggs?: object[] }).eggs ?? []) expect(Object.keys(e)).toEqual(["id"]);
  });
});

describe("splitSpoilers", () => {
  const { publicYaml, priv } = splitSpoilers(full);

  it("leaves no span text or egg passage in the public text", () => {
    for (const w of ["secret words", "two", "What it is", "How to find"]) expect(publicYaml).not.toContain(w);
    expect(publicYaml).toContain("!!sp:p1 sp!!");
  });

  it("round-trips through resolveSpoilers", () => {
    const back = resolveSpoilers(parse(publicYaml), priv) as { intro: string; eggs: { feat: string; body: string }[] };
    expect(back.intro).toBe("Hello !!sp secret words sp!! and !!sp two lines sp!! end.\n");
    expect(back.eggs[0]).toMatchObject({ feat: "What it is.\n", body: "How to find it.\n" });
    expect(buildLogSchema.shape.intro.safeParse(back.intro).success).toBe(true);
  });
});

describe("resolveSpoilers without a private file", () => {
  it("turns ids into a neutral span and passage", () => {
    const { publicYaml } = splitSpoilers(full);
    const out = resolveSpoilers(parse(publicYaml), { spans: {}, eggs: {} }) as { intro: string; eggs: { feat?: string; body: string }[] };
    expect(out.intro).toContain(`!!sp ${NOT_AVAILABLE} sp!!`);
    expect(out.intro).not.toContain("p1");
    expect(out.eggs[0]).toEqual({ id: "e-1", body: NOT_AVAILABLE });
  });

  it("leaves inline spans in a fixture set alone", () => {
    const doc = { intro: "a !!sp words sp!! b" };
    expect(resolveSpoilers(doc, { spans: {}, eggs: {} })).toEqual(doc);
  });
});
