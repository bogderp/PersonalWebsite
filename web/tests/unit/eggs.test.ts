// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initKonami } from "../../src/scenes/konami";
import { initEggs } from "../../src/lib/egg-spoilers";
import { FOUND_KEY, isFound, markFound, readSet } from "../../src/lib/eggs";

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("eggs store", () => {
  it("records found eggs", () => {
    const s = memory();
    markFound("pilot", s);
    expect(isFound("pilot", s)).toBe(true);
    expect(isFound("konami", s)).toBe(false);
    expect([...readSet(FOUND_KEY, s)]).toEqual(["pilot"]);
  });
  it("does not duplicate and survives corrupt storage", () => {
    const s = memory({ [FOUND_KEY]: "{oops" });
    markFound("pilot", s);
    markFound("pilot", s);
    expect(s.getItem(FOUND_KEY)).toBe('["pilot"]');
  });
  it("is a no-op without storage", () => {
    expect(() => markFound("pilot", null)).not.toThrow();
    expect(isFound("pilot", null)).toBe(false);
  });
});

describe("neutral ids", () => {
  it("honours found progress saved under the old ids", () => {
    const s = memory();
    markFound("konami", s);
    expect([isFound("e-3", s), isFound("e-1", s)]).toEqual([true, false]);
  });
});

describe("per-egg reveal", () => {
  const page = () => {
    document.body.innerHTML = ["pilot", "konami"]
      .map(
        (id) => `<li data-egg="${id}" data-state="locked">
          <div data-egg-body aria-hidden="true" inert>filler</div>
          <button data-egg-reveal hidden>reveal</button>
          <button data-egg-hide hidden>hide</button></li>`,
      )
      .join("") + `<dialog data-egg-dialog><p data-egg-ask></p></dialog><p data-egg-status></p>`;
    const dialog = document.querySelector<HTMLDialogElement>("dialog")!;
    dialog.showModal = vi.fn();
    return dialog;
  };
  const load = vi.fn(async (id: string) => `<p>secret ${id}</p>`);
  const body = (id: string) => document.querySelector(`[data-egg=${id}]`)!;
  const settle = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    localStorage.clear();
    load.mockClear();
  });

  it("leaves locked entries as filler and never loads them", () => {
    page();
    initEggs(document, load);
    expect(load).not.toHaveBeenCalled();
    expect(body("pilot").textContent).not.toContain("secret");
  });

  it("keeps every egg locked on load even when found or revealed, old ids included", async () => {
    for (const k of [FOUND_KEY, "eggs-revealed"]) localStorage.setItem(k, '["pilot","konami","e-1","e-2"]');
    page();
    initEggs(document, load);
    await settle();
    expect(load).not.toHaveBeenCalled();
    for (const id of ["pilot", "konami"]) {
      expect(body(id).getAttribute("data-state")).toBe("locked");
      expect(body(id).textContent).not.toContain("secret");
    }
  });

  it("re-locks an opened egg with Hide again and drops its text", async () => {
    const dialog = page();
    initEggs(document, load);
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-reveal]")!.click();
    dialog.returnValue = "show";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(body("pilot").getAttribute("data-state")).toBe("open");
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-hide]")!.click();
    expect(body("pilot").getAttribute("data-state")).toBe("locked");
    expect(body("pilot").textContent).not.toContain("secret");
    expect(body("pilot").textContent).toContain("filler");
    expect(body("pilot").querySelector("[data-egg-body]")!.hasAttribute("inert")).toBe(true);
    expect(body("pilot").querySelector<HTMLElement>("[data-egg-reveal]")!.hidden).toBe(false);
  });

  it("asks first, then reveals only the confirmed egg and stores nothing", async () => {
    const dialog = page();
    initEggs(document, load);
    document.querySelector<HTMLButtonElement>("[data-egg=konami] [data-egg-reveal]")!.click();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(dialog.querySelector("[data-egg-ask]")!.textContent).toContain("spoils a secret");
    expect(load).not.toHaveBeenCalled();
    dialog.returnValue = "show";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(body("konami").textContent).toContain("secret konami");
    expect(body("pilot").textContent).not.toContain("secret");
    expect(localStorage.length).toBe(0);
  });

  it("keeps the egg hidden when the visitor declines", async () => {
    const dialog = page();
    initEggs(document, load);
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-reveal]")!.click();
    dialog.returnValue = "keep";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(load).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it("does not open when the body fails to load", async () => {
    const dialog = page();
    initEggs(document, async () => Promise.reject(new Error("offline")));
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-reveal]")!.click();
    dialog.returnValue = "show";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(body("pilot").getAttribute("data-state")).toBe("locked");
    expect(document.querySelector("[data-egg-status]")!.textContent).toContain("would not load");
  });
});

describe("egg announcements", () => {
  it("records the egg named by a story:egg event as found, and only that one", () => {
    localStorage.clear();
    initKonami();
    document.dispatchEvent(new CustomEvent("story:egg", { detail: { id: "pilot" } }));
    expect(isFound("pilot")).toBe(true);
    expect(isFound("konami")).toBe(false);
  });
});
