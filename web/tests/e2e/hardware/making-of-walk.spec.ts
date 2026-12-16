import { expect, test, type Page } from "../fixtures";
import { keyOf, LAYER_7, lit, mkState } from "../helpers/making-of";
import { morphAfter } from "../helpers/motion";

// Real-time smoothness on a real GPU; the timing it checks is unit-tested in making-of-clock.test.ts.
async function ready(page: Page) {
  await page.goto("/making-of");
  test.skip((await page.locator(LAYER_7).count()) === 0, "this build log has no Layer 7");
  await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: 0 });
  test.skip((await page.evaluate(() => document.documentElement.dataset.gl)) !== "on", "no WebGL here");
  await expect.poll(async () => (await mkState(page)).morph, { timeout: 20_000 }).toBe("settled");
  await page.mouse.move(10, 450);
}

test("40 px reading steps down and back up: each section's model settles while it is read, never held half-formed @real @hardware", async ({ page }) => {
  test.setTimeout(480_000);
  await ready(page);
  const end = await page.evaluate(() => {
    const last = [...document.querySelectorAll<HTMLElement>("main [data-formation]")].at(-1)!;
    return Math.min(last.getBoundingClientRect().bottom + scrollY - innerHeight * 0.5, document.documentElement.scrollHeight - innerHeight - 1);
  });
  const seen = new Set<string>();
  const all = new Set((await page.locator("main [data-formation]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.formation!))).map(keyOf));
  // At rest, the model must be one the reader can see the text for, fully formed and drawn.
  const rest = async () => {
    const morph = await morphAfter(page, 1_900);
    expect(morph, `held at ${await page.evaluate(() => scrollY)}`).toBe("settled");
    const s = await mkState(page);
    const near = (await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("main [data-formation]")]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > -60 && r.top < innerHeight * 0.75; })
        .map((e) => e.dataset.formation!),
    )).map(keyOf);
    if (s.active !== "none") {
      expect(near).toContain(s.active);
      expect(await lit(page), `${s.active} drawn`).toBeGreaterThan(0.004);
      seen.add(s.active!);
    }
  };
  const tried = new Set<string>();
  const every = Math.round(await page.evaluate(() => (innerWidth < 1024 ? 1.2 : 0.55) * innerHeight) / 40);
  for (const dir of [1, -1]) {
    for (let i = 0; ; i++) {
      await page.mouse.wheel(0, 40 * dir);
      await page.waitForTimeout(50);
      const y = await page.evaluate(() => scrollY);
      // A section whose middle half holds the reading line, so a chapter shorter than the rest stride is still read.
      const under = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main [data-formation]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.top + r.height / 4 <= innerHeight * 0.4 && r.bottom - r.height / 4 > innerHeight * 0.4;
      })?.dataset.formation);
      const fresh = !!under && !tried.has(keyOf(under));
      if (fresh) tried.add(keyOf(under));
      if (i % every === every - 1 || fresh) await rest();
      if ((dir > 0 && y >= end) || (dir < 0 && y <= 0)) break;
    }
    await rest();
  }
  expect([...seen].sort()).toEqual([...all].sort());
});
