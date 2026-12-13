// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { RIDDLE_TEXT, SHOW_RIDDLE } from "../../src/lib/spikes";

describe("riddle spike", () => {
  const chicago = `<article class="beat" data-formation="chicago" data-camera="overview"><div class="beat-copy"></div></article>
<article class="beat" data-formation="chicago" data-camera="fly"><div class="beat-copy"></div></article>`;
  const runRiddle = (q: string) => {
    history.replaceState(null, "", `/${q}`);
    new Function(SHOW_RIDDLE)();
  };
  beforeEach(() => { document.body.innerHTML = chicago; });
  it("adds nothing without ?riddle=1", () => {
    runRiddle("");
    runRiddle("?riddle=0");
    expect(document.querySelector(".egg-riddle")).toBeNull();
  });
  it("adds one line to the overview beat only with ?riddle=1", () => {
    runRiddle("?riddle=1");
    const all = document.querySelectorAll<HTMLElement>(".egg-riddle");
    expect(all).toHaveLength(1);
    expect(all[0]!.textContent).toBe(RIDDLE_TEXT);
    expect(all[0]!.closest<HTMLElement>("article")!.dataset.camera).toBe("overview");
  });
});
