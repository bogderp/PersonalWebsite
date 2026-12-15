// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDebug } from "../../src/particles/debug";
import { PARAMS } from "../../src/particles/debug-registry";
import { LIVE_KEYS, type LiveControl, type Studio } from "../../src/particles/studio";
import { mountStudio } from "../../src/particles/studio-menu";

function fakeStudio() {
  const vals = new Map<string, string | null>();
  const sets: [string, string | null][] = [];
  const again: string[] = [];
  const studio = Object.fromEntries(
    LIVE_KEYS.map((k): [string, LiveControl] => [
      k,
      { get: () => vals.get(k) ?? null, set: (v) => (vals.set(k, v), sets.push([k, v])), again: () => again.push(k), options: () => ["willis", "adler"] },
    ]),
  ) as Studio;
  return { studio, vals, sets, again };
}

const field = (name: string) => document.querySelector<HTMLSelectElement | HTMLButtonElement>(`[data-param="${name}"]`)!;
const pick = (name: string, v: string) => {
  const s = field(name) as HTMLSelectElement;
  s.value = v;
  s.dispatchEvent(new Event("change"));
};

describe("studio menu", () => {
  const go = vi.fn();
  beforeEach(() => {
    go.mockReset();
    sessionStorage.clear();
    history.replaceState(null, "", "/?debug");
  });
  afterEach(() => (document.body.innerHTML = ""));

  it("mounts one Studio toggle, collapsed, with URL params as a closed subsection", async () => {
    await mountStudio(fakeStudio().studio, { go });
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent === "Studio")!;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(btn.getAttribute("aria-controls")!)!.hidden).toBe(true);
    const sub = document.querySelector<HTMLDetailsElement>("details.studio-url")!;
    expect(sub.open).toBe(false);
    expect(sub.querySelector("summary")!.textContent).toMatch(/URL params/);
  });

  it("gives every live param a control outside the URL params subsection", async () => {
    await mountStudio(fakeStudio().studio, { go });
    for (const k of LIVE_KEYS) {
      expect(field(k), k).not.toBeNull();
      expect(field(k).closest("details.studio-url"), k).toBeNull();
    }
    for (const p of PARAMS.filter((p) => "bootOnly" in p && p.page !== "dev")) expect(field(p.name)!.closest("details.studio-url"), p.name).not.toBeNull();
  });

  it("applies a fireworks kind live and mirrors it into the URL without navigating", async () => {
    const f = fakeStudio();
    const replace = vi.spyOn(history, "replaceState");
    await mountStudio(f.studio, { go });
    pick("fireworks", "willow");
    expect(f.sets).toEqual([["fireworks", "willow"]]);
    expect(go).not.toHaveBeenCalled();
    expect(String(replace.mock.calls.at(-1)![2])).toMatch(/[?&]fireworks=willow/);
    expect(location.search).toMatch(/fireworks=willow/);
  });

  it("applies a morph pin live and clears it back to the rotation", async () => {
    const f = fakeStudio();
    await mountStudio(f.studio, { go });
    pick("morph", "traces");
    pick("morph", "");
    expect(f.sets).toEqual([["morph", "traces"], ["morph", null]]);
    expect(location.search).not.toMatch(/morph/);
    expect(go).not.toHaveBeenCalled();
  });

  it("toggles pilot as a flag and drops the clashing fly-by opener from the URL", async () => {
    history.replaceState(null, "", "/?debug&fly=willis");
    const f = fakeStudio();
    await mountStudio(f.studio, { go });
    (field("pilot") as HTMLButtonElement).click();
    expect(f.sets).toEqual([["pilot", ""]]);
    expect(location.search).toBe("?debug&pilot");
  });

  it("fires the current value again from its action button", async () => {
    const f = fakeStudio();
    await mountStudio(f.studio, { go });
    document.querySelector<HTMLButtonElement>('[data-again="fireworks"]')!.click();
    expect(f.again).toEqual(["fireworks"]);
  });

  it("shows the engine readout only inside the open sheet, with fps on the closed tab", async () => {
    vi.spyOn(performance, "now").mockReturnValue(10_000);
    const tick = createDebug(true)!;
    await mountStudio(fakeStudio().studio, { go });
    tick({ dt: 1 / 60, beat: "hello", pos: 0, art: "right", level: 2, cam: { yaw: 0, pitch: 0, zoom: 1 }, flyW: 0, route: "", dots: 512, shot: "", detail: "", eye: null, pilot: "", intro: "rain", look: null });
    const tab = document.querySelector<HTMLButtonElement>(".studio-tab")!;
    expect(tab.dataset.fps).toBe("60");
    expect(document.querySelectorAll(".studio > :not(#studio-panel):not(.studio-tab)")).toHaveLength(0);
    tab.click();
    const read = document.querySelector("#studio-panel .studio-read")!;
    expect([...read.querySelectorAll("dt")].map((d) => d.textContent)).toContain("level");
    expect(read.textContent).toMatch(/rain/);
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.getElementById("studio-panel")!.hidden).toBe(true);
    expect(document.activeElement).toBe(tab);
  });

  it("offers short value sets as pressed buttons and applies them live", async () => {
    const f = fakeStudio();
    await mountStudio(f.studio, { go });
    document.querySelector<HTMLButtonElement>('[data-param="trio"] [data-value="spot"]')!.click();
    expect(f.sets).toEqual([["trio", "spot"]]);
    expect(go).not.toHaveBeenCalled();
  });

  it("locks one split slider at a time and rebalances the others", async () => {
    const f = fakeStudio();
    await mountStudio(f.studio, { go });
    const lock = (k: string) => document.querySelector<HTMLButtonElement>(`[data-lock="${k}"]`)!;
    lock("dust").click();
    lock("name").click();
    expect([lock("dust"), lock("name")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    lock("name").click();
    lock("dust").click();
    const sky = field("skyshare") as unknown as HTMLInputElement;
    sky.value = "0.45";
    sky.dispatchEvent(new Event("input"));
    expect(f.vals.get("skyshare")).toBe("0.45");
    expect(f.vals.get("dustshare")).toBeNull();
    expect(f.vals.get("nameshare")).toBe("0.45");
    expect(location.search).toMatch(/skyshare=0.45/);
  });

  it("reloads for a boot-only param, as before", async () => {
    await mountStudio(fakeStudio().studio, { go });
    pick("dots", "512");
    expect(go).toHaveBeenCalledWith(expect.stringMatching(/[?&]dots=512/));
  });
});
