// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTwoUp } from "../../src/particles/two-up";

const beat = (formation: string, id = "") =>
  `<article class="beat" data-beat="0" data-formation="${formation}"${id ? ` id="${id}"` : ""}><div class="beat-copy">x</div></article>`;

const at = (f: number) => beat("projects").replace("data-formation", `data-focus="${f}" data-formation`);

describe("applyTwoUp anchor", () => {
  const spy = vi.fn();
  beforeEach(() => {
    spy.mockReset();
    Element.prototype.scrollIntoView = function (this: Element, o?: unknown) {
      spy(this, o);
    };
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
  });
  afterEach(() => {
    document.body.innerHTML = "";
    history.replaceState(null, "", "/");
  });

  it("re-scrolls an anchor to a plain section instantly", () => {
    document.body.innerHTML = `<section id="chicago"></section>${beat("pillars")}${beat("pillars")}${beat("pillars")}`;
    history.replaceState(null, "", "/#chicago");
    applyTwoUp();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(document.getElementById("chicago"));
    expect(spy.mock.calls[0]![1]).toEqual({ behavior: "instant" });
  });

  it("lands an anchor to a grouped beat on its group screen", () => {
    document.body.innerHTML = beat("pillars") + beat("pillars", "mid") + beat("pillars");
    history.replaceState(null, "", "/#mid");
    applyTwoUp();
    const group = document.querySelector("article[data-group='trio']");
    expect(spy.mock.calls[0]![0]).toBe(group);
    expect(group!.contains(document.getElementById("mid"))).toBe(true);
  });

  it("groups the pillars and the projects into two separate trios", () => {
    document.body.innerHTML = [1, 2, 3].map(() => beat("pillars")).join("") + [1, 2, 3].map(at).join("");
    applyTwoUp();
    const groups = [...document.querySelectorAll<HTMLElement>("article[data-group='trio']")];
    expect(groups.map((g) => g.dataset.formation)).toEqual(["pillars", "projects"]);
    for (const g of groups) expect(g.querySelectorAll(".two-cell")).toHaveLength(3);
  });

  it("groups the projects trio and duo into separate screens by focus", () => {
    document.body.innerHTML = [1, 2, 3, 4, 5].map(at).join("");
    applyTwoUp();
    const groups = [...document.querySelectorAll<HTMLElement>("article[data-group]")];
    expect(groups.map((g) => g.dataset.group)).toEqual(["trio", "duo"]);
    expect(groups.map((g) => g.querySelectorAll(".two-cell").length)).toEqual([3, 2]);
    expect(groups.map((g) => g.dataset.focus)).toEqual(["3", "4"]);
  });

  it("groups the career pair into its own duo", () => {
    const c = (f: number) => beat("career-pair").replace("data-formation", `data-focus="${f}" data-formation`);
    document.body.innerHTML = c(1) + c(2);
    applyTwoUp();
    const g = document.querySelector<HTMLElement>("article[data-group='duo']");
    expect(g?.dataset.formation).toBe("career-pair");
    expect(g?.querySelectorAll(".two-cell")).toHaveLength(2);
  });

  it("does nothing without a hash", () => {
    document.body.innerHTML = beat("pillars") + beat("pillars") + beat("pillars");
    applyTwoUp();
    expect(spy).not.toHaveBeenCalled();
  });
});
