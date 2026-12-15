// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initKonami } from "../../src/scenes/konami";
import { initEggs } from "../../src/lib/egg-spoilers";
import { FOUND_KEY, REVEALED_KEY, isFound, isOpen, markFound, markRevealed, readSet } from "../../src/lib/eggs";

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("eggs store", () => {
  it("records found and revealed separately", () => {
    const s = memory();
    markFound("pilot", s);
    markRevealed("konami", s);
    expect(isFound("pilot", s)).toBe(true);
    expect(isFound("konami", s)).toBe(false);
    expect(isOpen("pilot", s) && isOpen("konami", s)).toBe(true);
    expect([...readSet(FOUND_KEY, s)]).toEqual(["pilot"]);
    expect([...readSet(REVEALED_KEY, s)]).toEqual(["konami"]);
  });
  it("opens nothing it was not told about", () => expect(isOpen("pilot", memory())).toBe(false));
  it("does not duplicate and survives corrupt storage", () => {
    const s = memory({ [FOUND_KEY]: "{oops" });
    markFound("pilot", s);
    markFound("pilot", s);
    expect(s.getItem(FOUND_KEY)).toBe('["pilot"]');
  });
  it("is a no-op without storage", () => {
    expect(() => markFound("pilot", null)).not.toThrow();
    expect(isOpen("pilot", null)).toBe(false);
  });
});

describe("neutral ids", () => {
  it("honours progress saved under the old ids, found or revealed", () => {
    const s = memory();
    markFound("konami", s);
    markRevealed("pilot", s);
    expect([isFound("e-3", s), isOpen("e-1", s), isOpen("e-2", s)]).toEqual([true, true, false]);
  });
});

describe("per-egg reveal", () => {
  const page = () => {
    document.body.innerHTML = ["pilot", "konami"]
      .map(
        (id) => `<li data-egg="${id}" data-state="locked">
          <div data-egg-body aria-hidden="true" inert>filler</div>
          <button data-egg-reveal hidden>reveal</button></li>`,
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

  it("opens a found egg unblurred and keeps the other locked", async () => {
    localStorage.setItem(FOUND_KEY, '["pilot"]');
    page();
    initEggs(document, load);
    await settle();
    expect(body("pilot").getAttribute("data-state")).toBe("open");
    expect(body("pilot").textContent).toContain("secret pilot");
    expect(body("konami").getAttribute("data-state")).toBe("locked");
    expect(body("konami").textContent).not.toContain("secret");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asks first, then reveals only the confirmed egg and remembers it as revealed", async () => {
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
    expect([...readSet(REVEALED_KEY)]).toEqual(["konami"]);
    expect(isFound("konami")).toBe(false);
  });

  it("keeps the egg hidden when the visitor declines", async () => {
    const dialog = page();
    initEggs(document, load);
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-reveal]")!.click();
    dialog.returnValue = "keep";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(load).not.toHaveBeenCalled();
    expect(readSet(REVEALED_KEY).size).toBe(0);
  });

  it("does not remember a reveal that failed to load", async () => {
    const dialog = page();
    initEggs(document, async () => Promise.reject(new Error("offline")));
    document.querySelector<HTMLButtonElement>("[data-egg=pilot] [data-egg-reveal]")!.click();
    dialog.returnValue = "show";
    dialog.dispatchEvent(new Event("close"));
    await settle();
    expect(readSet(REVEALED_KEY).size).toBe(0);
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
