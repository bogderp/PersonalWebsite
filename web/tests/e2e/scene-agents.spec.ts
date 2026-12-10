import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { frameSnapshot, scrollThrough, waitForMotion } from "./helpers/motion";

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const SCENE = '[data-scene="agents"]';
const settle = (page: Page) => page.waitForTimeout(1800);

// Scroll so the timeline sits at `stage` stages in: pinned 300% maps 6 stages onto 3 viewports.
async function goTo(page: Page, stage: number, pinned: boolean) {
  await page.evaluate(
    ([st, pin]) => {
      const root = document.querySelector<HTMLElement>('[data-scene="agents"]')!;
      const spacer = root.closest(".pin-spacer") as HTMLElement | null;
      const doc = (el: Element) => el.getBoundingClientRect().top + scrollY;
      if (pin && spacer) scrollTo(0, doc(spacer) + (st / 6) * 3 * innerHeight);
      else {
        // inline range: top 85% to top 35% of the viewport
        const start = doc(root) - innerHeight * 0.85;
        scrollTo(0, start + (st / 6) * innerHeight * 0.5);
      }
    },
    [stage, pinned] as const,
  );
  await settle(page);
}

const opacities = (page: Page, sel: string) =>
  page.evaluate(
    (s) =>
      [...document.querySelectorAll(s)]
        .filter((e) => getComputedStyle(e.closest("svg")!).display !== "none")
        .map((e) => Number(getComputedStyle(e).opacity)),
    sel,
  );

const drawn = (page: Page) =>
  page.evaluate(() => {
    const svg = [...document.querySelectorAll<SVGSVGElement>(`[data-scene="agents"] svg.graph`)].find(
      (s) => getComputedStyle(s).display !== "none",
    )!;
    return [...svg.querySelectorAll<SVGPathElement>("path.draw")].map((p) => {
      const first = parseFloat(getComputedStyle(p).strokeDasharray.split(/[ ,]+/)[0] ?? "0") || 0;
      return first / p.getTotalLength();
    });
  });

test("stages reveal in order while pinned", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  await page.locator(SCENE).scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, 0));
  await settle(page);
  expect(Math.max(...(await opacities(page, '[data-scene="agents"] circle[data-stage="2"]')))).toBeLessThan(0.05);
  await goTo(page, 3, true);
  for (const o of await opacities(page, '[data-scene="agents"] circle[data-stage="3"]')) expect(o).toBe(1);
  for (const o of await opacities(page, '[data-scene="agents"] circle[data-stage="5"]')) expect(o).toBeLessThan(0.05);
});

test("strokes draw from the left as the stages pass", async ({ page }, info) => {
  test.skip(info.project.name === "w768");
  const mobile = info.project.name === "w375";
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await page.evaluate(() => scrollTo(0, 0));
  await settle(page);
  for (const f of await drawn(page)) expect(f).toBeLessThan(0.01);
  for (const o of await opacities(page, `${SCENE} path.line:not(.draw)`)) expect(o).toBe(0);
  await goTo(page, 3, !mobile);
  const [trunk] = await drawn(page);
  expect(trunk).toBeGreaterThan(0.3);
  expect(trunk).toBeLessThan(0.7);
});

test("a token travels each branch", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const at = () =>
    page.evaluate(() => {
      const svg = [...document.querySelectorAll<SVGSVGElement>(`[data-scene="agents"] svg.graph`)].find(
        (s) => getComputedStyle(s).display !== "none",
      )!;
      const tokens = [...svg.querySelectorAll<SVGCircleElement>("circle.token")];
      const paths = [...svg.querySelectorAll<SVGPathElement>("path.line[data-branch]")];
      return tokens.map((t, i) => {
        const path = paths[i]!;
        const r = t.getBoundingClientRect();
        const pt = svg.createSVGPoint();
        pt.x = r.x + r.width / 2;
        pt.y = r.y + r.height / 2;
        const local = pt.matrixTransform(path.getScreenCTM()!.inverse());
        const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        const probe = path.cloneNode() as SVGPathElement;
        probe.setAttribute("data-probe", "");
        probe.style.cssText = `vector-effect:none;stroke-width:${6 / scale}px;stroke-linecap:butt`;
        path.after(probe);
        const hit = probe.isPointInStroke(local);
        probe.remove();
        return { opacity: Number(getComputedStyle(t).opacity), hit, x: local.x };
      });
    });
  await goTo(page, 2, true);
  const early = await at();
  await goTo(page, 3, true);
  const later = await at();
  expect(later).toHaveLength(3);
  later.forEach((t, i) => {
    expect(t.opacity).toBeGreaterThan(0.9);
    expect(t.hit).toBe(true);
    expect(t.x).toBeGreaterThan(early[i]!.x);
  });
});

test("rests on the still frame with every indicator hidden", async ({ page, browser }, info) => {
  const viewport = page.viewportSize()!;
  for (const route of ["/", "/agents"]) {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport });
    const off = await ctx.newPage();
    await off.goto(route);
    const expected = await frameSnapshot(off.locator(SCENE));
    await ctx.close();

    await page.goto(route);
    await waitForMotion(page, modeOf(info.project.name));
    await scrollThrough(page);
    expect(await frameSnapshot(page.locator(SCENE))).toEqual(expected);
    const state = await page.evaluate(() => {
      const root = document.querySelector('[data-scene="agents"]')!;
      const css = (e: Element) => getComputedStyle(e);
      return {
        lines: [...root.querySelectorAll("path.line:not(.draw)")].map((p) => [css(p).opacity, css(p).strokeDasharray]),
        hidden: [...root.querySelectorAll("path.draw, circle.token, .indicator")].map((e) => css(e).opacity),
        inlineDash: [...root.querySelectorAll("path.line:not(.draw)")].filter((p) => /dash/.test(p.getAttribute("style") ?? "")).length,
      };
    });
    for (const [opacity, dash] of state.lines) expect([opacity, dash]).toEqual(["1", "none"]);
    for (const o of state.hidden) expect(o).toBe("0");
    expect(state.inlineDash).toBe(0);
  }
});

test("stage text stays at full contrast all the way through", async ({ page }, info) => {
  test.skip(info.project.name === "w768");
  const mobile = info.project.name === "w375";
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const check = async () => {
    const r = await new AxeBuilder({ page }).include(SCENE).withRules(["color-contrast"]).analyze();
    expect(r.violations).toEqual([]);
  };
  await page.evaluate(() => scrollTo(0, 0));
  await goTo(page, 0.5, !mobile);
  await check();
  await goTo(page, 3, !mobile);
  await check();
  await goTo(page, 5.5, !mobile);
  await check();
});

test("finished branch strokes reach their end on screen before the swap", async ({ page }, info) => {
  test.skip(info.project.name === "w768");
  const mobile = info.project.name === "w375";
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await goTo(page, 5.5, !mobile);
  const gaps = await page.evaluate(() => {
    const svg = [...document.querySelectorAll<SVGSVGElement>(`[data-scene="agents"] svg.graph`)].find(
      (s) => getComputedStyle(s).display !== "none",
    )!;
    return [...svg.querySelectorAll<SVGPathElement>("path.line[data-branch] + path.draw")].map((p) => {
      const m = p.getScreenCTM()!;
      const screenLen = p.getTotalLength() * Math.hypot(m.a, m.b);
      const dash = parseFloat(getComputedStyle(p).strokeDasharray.split(/[ ,]+/)[0] ?? "0") || 0;
      return screenLen - dash;
    });
  });
  expect(gaps.length).toBeGreaterThan(1);
  for (const g of gaps) expect(Math.abs(g)).toBeLessThanOrEqual(1);
});
