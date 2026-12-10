import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";
import { scrollThrough, waitForMotion } from "./helpers/motion";

const set = process.env.CONTENT_SET ?? "example";
const workDir = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/work/`, import.meta.url));
// Undefined when the set has no work pages (real); work-page steps then skip.
const workId = readdirSync(workDir).find((f) => f.endsWith(".md"))?.replace(/\.md$/, "");

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const THREAD = 'svg.thread[data-motion-only][aria-hidden="true"]';
const FORBIDDEN = ["H1", "H2", "H3", "P", "LI", "A", "FIGCAPTION", "BUTTON", "SUMMARY"];

test.beforeEach(({}, info) => {
  test.skip(info.project.name === "w768", "the thread is checked at w1440 and w375");
});

type Pt = { x: number; y: number };
type Box = { l: number; t: number; r: number; b: number };
type Geometry = { ends: { from: Pt; to: Pt }[]; boxes: Record<string, Box>; agentsKind: "h" | "v" };

async function scrollAt(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(1500);
}

// Page coordinates of each connector's ends and of the anchor boxes at the current scroll.
async function geometry(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const shown = (sel: string) =>
      [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0) as Element;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY };
    };
    const svg = document.querySelector("svg.thread")!;
    const o = svg.getBoundingClientRect();
    const ends = [...svg.querySelectorAll<SVGPathElement>("path.connector")].map((p) => {
      const at = (len: number) => {
        const pt = p.getPointAtLength(len);
        return { x: o.left + scrollX + pt.x, y: o.top + scrollY + pt.y };
      };
      return { from: at(0), to: at(p.getTotalLength()) };
    });
    const graph = shown("[data-scene=agents] svg.graph");
    return {
      ends,
      agentsKind: graph.classList.contains("h") ? "h" : "v",
      boxes: {
        hero: box(shown("[data-scene=signal] svg.trace")),
        stateTrace: box(shown("[data-scene=state] svg.trace")),
        stateStrip: box(shown("[data-scene=state] .strip")),
        career: box(shown("[data-scene=career] .wide .strip, [data-scene=career] .narrow .track")),
        agents: box(graph),
      },
    } as Geometry;
  });
}

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(2);
const inside = (p: Pt, b: Box) => {
  expect(p.x).toBeGreaterThanOrEqual(b.l - 2);
  expect(p.x).toBeLessThanOrEqual(b.r + 2);
  expect(p.y).toBeGreaterThanOrEqual(b.t - 2);
  expect(p.y).toBeLessThanOrEqual(b.b + 2);
};
const middle = (b: Box) => (b.t + b.b) / 2;

function checkConnector(g: Geometry, i: number) {
  const e = g.ends[i]!;
  const b = g.boxes;
  if (i === 0) {
    inside(e.from, b.hero!);
    near(e.from.y, middle(b.hero!));
    inside(e.to, b.stateTrace!);
    near(e.to.y, middle(b.stateTrace!));
  } else if (i === 1) {
    inside(e.from, b.stateStrip!);
    near(e.from.x, b.stateStrip!.l);
    near(e.from.y, middle(b.stateStrip!));
    inside(e.to, b.career!);
    near(e.to.x, b.career!.l);
    near(e.to.y, middle(b.career!));
  } else {
    inside(e.from, b.career!);
    near(e.from.x, b.career!.l);
    near(e.from.y, middle(b.career!));
    inside(e.to, b.agents!);
    if (g.agentsKind === "h") {
      near(e.to.x, b.agents!.l);
      near(e.to.y, middle(b.agents!));
    } else {
      near(e.to.x, (b.agents!.l + b.agents!.r) / 2);
      near(e.to.y, b.agents!.t);
    }
  }
}

// Scroll just past the pin that holds the connector's start scene, where its anchor has settled.
async function releaseY(page: Page, scene: string): Promise<number> {
  return page.evaluate((name) => {
    const spacer = document.querySelector(`[data-scene="${name}"]`)!.closest(".pin-spacer");
    if (!spacer) return 0;
    const r = spacer.getBoundingClientRect();
    return r.bottom + scrollY - 100;
  }, scene);
}

async function checkAnchors(page: Page) {
  const from = ["signal", "state", "career"];
  for (let i = 0; i < 3; i++) {
    await scrollAt(page, await releaseY(page, from[i]!));
    checkConnector(await geometry(page), i);
  }
  await scrollAt(page, 0);
}

async function open(page: Page, project: string) {
  await page.goto("/");
  await waitForMotion(page, modeOf(project));
  await expect(page.locator(THREAD)).toHaveCount(1);
}

const hiddenAll = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("svg.thread .connector, svg.thread .head")].map((e) => getComputedStyle(e).visibility),
  );

// Scans for where the first connector starts drawing, then samples `frac` of the way to the state pin.
async function sampleY(page: Page, frac = 0.6): Promise<{ y: number; pinStart: number }> {
  const pinStart = await page.evaluate(
    () => document.querySelector("[data-scene=state]")!.closest(".pin-spacer")!.getBoundingClientRect().top + scrollY,
  );
  const first = page.locator(`${THREAD} path.connector`).first();
  let start = pinStart;
  for (let y = 0; y < pinStart; y += 100) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(250);
    if ((await first.evaluate((p) => getComputedStyle(p).visibility)) === "visible") {
      start = y;
      break;
    }
  }
  await scrollAt(page, 0);
  expect(start, "the first connector draws before the state pin").toBeLessThan(pinStart);
  return { y: start + (pinStart - start) * frac, pinStart };
}

test("the thread is decoration on / only", async ({ page, browser }, info) => {
  await open(page, info.project.name);
  await expect(page.locator(`${THREAD} path.connector`)).toHaveCount(3);
  await expect(page.locator(`${THREAD} circle.head`)).toHaveCount(3);

  const none = async (route: string, setup?: (p: Page) => Promise<void>) => {
    await page.goto(route);
    await setup?.(page);
    await page.waitForTimeout(1500);
    await expect(page.locator("svg.thread")).toHaveCount(0);
  };
  await none("/agents", (p) => waitForMotion(p, modeOf(info.project.name)));
  if (workId) await none(`/work/${workId}`);

  const reduced = await browser.newContext({ reducedMotion: "reduce", viewport: page.viewportSize()! });
  const r = await reduced.newPage();
  await r.goto("/");
  await r.waitForTimeout(1500);
  await expect(r.locator("svg.thread")).toHaveCount(0);
  await reduced.close();

  const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const j = await noJs.newPage();
  await j.goto("/");
  await expect(j.locator("svg.thread")).toHaveCount(0);
  await noJs.close();

  await page.route("**/harness*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off", { timeout: 10_000 });
  await expect(page.locator("svg.thread")).toHaveCount(0);
});

test("switching reduced motion on removes the overlay", async ({ page }, info) => {
  await open(page, info.project.name);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("svg.thread")).toHaveCount(0);
});

test("mounting logs no console errors and every connector gets a path", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await stubStatus(page);
  await open(page, info.project.name);
  await scrollThrough(page);
  const ds = await page.locator(`${THREAD} path.connector`).evaluateAll((ps) => ps.map((p) => p.getAttribute("d") ?? ""));
  expect(ds).toHaveLength(3);
  for (const d of ds) expect(d).toMatch(/^M-?[\d.]+,-?[\d.]+/);
  for (const d of ds) expect(d).not.toContain("NaN");
  expect(errors).toEqual([]);
});

test("connector ends sit on their anchors", async ({ page }, info) => {
  await open(page, info.project.name);
  await checkAnchors(page);
});

test("the ends follow a resize", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "resizes from the desktop width");
  await open(page, "w1440");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(1500);
  await checkAnchors(page);

  await page.setViewportSize({ width: 767, height: 900 });
  await waitForMotion(page, "mobile");
  await page.waitForTimeout(1500);
  await checkAnchors(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await waitForMotion(page, "desktop");
  await page.waitForTimeout(1500);
  await checkAnchors(page);
});

test("a connector draws to the next line, then retracts into it", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "pins only on desktop");
  await open(page, "w1440");
  const { y, pinStart } = await sampleY(page);
  const first = page.locator(`${THREAD} path.connector`).first();
  await scrollAt(page, y);
  expect(await first.evaluate((p) => getComputedStyle(p).visibility)).toBe("visible");
  expect(parseFloat(await first.evaluate((p) => getComputedStyle(p).strokeDasharray))).toBeGreaterThan(0);
  await scrollAt(page, pinStart);
  expect(await first.evaluate((p) => getComputedStyle(p).visibility)).toBe("hidden");
});

test("the hero connector joins while the hero trace is still on screen", async ({ page }, info) => {
  await open(page, info.project.name);
  const first = page.locator(`${THREAD} path.connector`).first();
  const trace = page.locator("[data-scene=signal] svg.trace");
  const mid = await trace.evaluate((el) => el.getBoundingClientRect().top + scrollY + el.getBoundingClientRect().height / 2);
  const vh = page.viewportSize()!.height;
  // The trace sits a quarter-screen above the middle: still visible, and the join should be drawing.
  await scrollAt(page, mid - vh / 2 + vh / 4);
  expect(await trace.evaluate((el) => el.getBoundingClientRect().bottom > 0)).toBe(true);
  expect(await first.evaluate((p) => getComputedStyle(p).visibility)).toBe("visible");
});

test("a dot rides each drawing head", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "pins only on desktop");
  await open(page, "w1440");
  // Early, while the dot still leads the head (it hides once the head reaches the turn).
  const { y } = await sampleY(page, 0.2);
  await scrollAt(page, y);
  const r = await page.evaluate(() => {
    const path = document.querySelector<SVGPathElement>("svg.thread path.connector")!;
    const dot = document.querySelector<SVGCircleElement>("svg.thread circle.head")!;
    const cs = getComputedStyle(path);
    const head = parseFloat(cs.strokeDasharray) - parseFloat(cs.strokeDashoffset);
    const m = path.getScreenCTM()!;
    const at = path.getPointAtLength(head);
    const pt = new DOMPoint(at.x, at.y).matrixTransform(m);
    const d = dot.getBoundingClientRect();
    return {
      visible: getComputedStyle(dot).visibility,
      dx: d.left + d.width / 2 - pt.x,
      dy: d.top + d.height / 2 - pt.y,
      head,
    };
  });
  expect(r.visible).toBe("visible");
  expect(r.head).toBeGreaterThan(0);
  near(r.dx, 0);
  near(r.dy, 0);
});

test("no connector shows while a section is pinned", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440", "pins only on desktop");
  await open(page, "w1440");
  const tops = await page.evaluate(() =>
    [...document.querySelectorAll(".pin-spacer")].map((s) => s.getBoundingClientRect().top + scrollY),
  );
  expect(tops.length).toBeGreaterThanOrEqual(3);
  for (const top of tops) {
    await scrollAt(page, top + 200);
    const states = await hiddenAll(page);
    expect(states).toHaveLength(6);
    expect(new Set(states)).toEqual(new Set(["hidden"]));
  }
});

test("scrolled past, nothing remains", async ({ page }, info) => {
  await open(page, info.project.name);
  await scrollThrough(page);
  expect(new Set(await hiddenAll(page))).toEqual(new Set(["hidden"]));
});

test("connectors stay in the margins", async ({ page }, info) => {
  await open(page, info.project.name);
  for (let i = 0; i < 3; i++) {
    const g = await geometry(page);
    await scrollAt(page, g.ends[i]!.to.y - (page.viewportSize()!.height * 7) / 10);
    const hits = await page.evaluate(
      ({ i, forbidden }) => {
        const svg = document.querySelector("svg.thread")!;
        const p = svg.querySelectorAll<SVGPathElement>("path.connector")[i]!;
        const o = svg.getBoundingClientRect();
        const anchors = [...document.querySelectorAll("[data-scene] svg.trace, [data-scene] .strip, [data-scene] .track, [data-scene] svg.graph")]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0);
        const bad: string[] = [];
        for (let len = 0; len <= p.getTotalLength(); len += 8) {
          const pt = p.getPointAtLength(len);
          const x = o.left + pt.x;
          const y = o.top + pt.y;
          if (y < 0 || y >= innerHeight || x < 0 || x >= innerWidth) continue;
          if (anchors.some((r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1)) continue;
          for (const el of document.elementsFromPoint(x, y))
            if (forbidden.includes(el.tagName)) bad.push(`${el.tagName} at ${Math.round(x)},${Math.round(y)}`);
        }
        return bad;
      },
      { i, forbidden: FORBIDDEN },
    );
    expect(hits, `connector ${i}`).toEqual([]);
    await scrollAt(page, 0);
  }
});
