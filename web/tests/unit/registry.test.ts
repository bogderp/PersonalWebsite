import { describe, expect, it } from "vitest";
import { placeholder } from "../../src/particles/formations/placeholder";
import { FORMATION_IDS } from "../../src/particles/ids";
import { createRegistry, LOADERS, rememberDef } from "../../src/particles/registry";
import type { FormationDef } from "../../src/particles/types";

const real: FormationDef = { ...placeholder, view: { ...placeholder.view, w: 9 } };

describe("registry", () => {
  it("maps every FormationId to a loader", () => {
    expect(Object.keys(LOADERS).sort()).toEqual([...FORMATION_IDS].sort());
    for (const id of FORMATION_IDS) expect(typeof LOADERS[id]).toBe("function");
  });
  it("shares one module between paired ids", () => {
    expect(LOADERS["helix-unwind"]).toBe(LOADERS.helix);
    expect(LOADERS["network-web"]).toBe(LOADERS.network);
    expect(LOADERS["mosaic-streams"]).toBe(LOADERS.mosaic);
    expect(LOADERS["agent-paths"]).toBe(LOADERS.agents);
  });
  it("returns the module's entry for the id", async () => {
    const load = createRegistry({ ...LOADERS, helix: async () => ({ formations: { helix: real } }) });
    expect(await load("helix")).toEqual({ def: real, fallback: false });
  });
  it("falls back to placeholder for a stubbed or throwing module", async () => {
    const load = createRegistry({
      ...LOADERS,
      helix: async () => ({ formations: {} }),
      network: async () => {
        throw new Error("chunk 404");
      },
    });
    expect(await load("helix")).toEqual({ def: placeholder, fallback: true });
    expect(await load("network")).toEqual({ def: placeholder, fallback: true });
  });
  it("retries a rejected module on the next call", async () => {
    let calls = 0;
    const load = createRegistry({
      ...LOADERS,
      music: async () => {
        if (++calls === 1) throw new Error("net");
        return { formations: { music: real } };
      },
    });
    expect((await load("music")).fallback).toBe(true);
    expect((await load("music")).fallback).toBe(false);
    await load("music");
    expect(calls).toBe(2);
  });
  it("resolves every id through the real loaders", async () => {
    const load = createRegistry(LOADERS);
    for (const id of FORMATION_IDS) expect((await load(id)).def.view).toBeDefined();
  });
  it("rememberDef pins real defs but not the fallback", () => {
    const defs = new Map();
    rememberDef(defs, "helix", { def: placeholder, fallback: true });
    expect(defs.size).toBe(0);
    rememberDef(defs, "helix", { def: real, fallback: false });
    expect(defs.get("helix")).toEqual({ def: real, fallback: false });
  });
});
