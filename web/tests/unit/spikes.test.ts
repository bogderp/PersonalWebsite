// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { HIDE_SPIKE_BEATS } from "../../src/lib/spikes";

const page = `<nav class="timeline"><ol><li><a href="#manufacturing">a</a></li><li><a href="#manufacturing-integration">b</a></li><li><a href="#manufacturing-install">c</a></li></ol></nav>
<section class="act"><article class="beat" data-beat="0" data-formation="factory" data-focus="1"></article>
<article class="beat" id="manufacturing-integration" data-beat="1" data-formation="factory" data-focus="2"></article>
<article class="beat" id="manufacturing-install" data-beat="2" data-formation="factory" data-focus="3"></article></section>
<section class="act"><article class="beat" id="chicago" data-beat="3" data-formation="chicago"></article></section>`;
const run = (q: string) => {
  history.replaceState(null, "", `/${q}`);
  new Function(HIDE_SPIKE_BEATS)();
};

describe("mfg spike", () => {
  beforeEach(() => { document.body.innerHTML = page; });
  it("drops the third factory beat, its tick, and renumbers the beats", () => {
    run("");
    expect(document.querySelectorAll('article.beat[data-formation="factory"]')).toHaveLength(2);
    expect(document.querySelector('a[href="#manufacturing-install"]')).toBeNull();
    expect([...document.querySelectorAll<HTMLElement>("article.beat")].map((b) => b.dataset.beat)).toEqual(["0", "1", "2"]);
  });
  it("keeps all three with ?mfg=3", () => {
    run("?mfg=3");
    expect(document.querySelectorAll('article.beat[data-formation="factory"]')).toHaveLength(3);
    expect(document.querySelector('a[href="#manufacturing-install"]')).not.toBeNull();
  });
});
