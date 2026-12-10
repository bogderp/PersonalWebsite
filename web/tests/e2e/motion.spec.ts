import { expect, test, type Browser, type Page } from "@playwright/test";
import { appendFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { frameSnapshot, jsResources, layoutWrites, scrollThrough, waitForMotion } from "./helpers/motion";

const workDir = fileURLToPath(
  new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`, import.meta.url),
);
const firstWork = readdirSync(workDir).filter((f) => f.endsWith(".md")).sort()[0]?.replace(/\.md$/, "");

const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const spacers = (page: Page) => page.locator(".pin-spacer");
const animated = "[data-animate]:not([data-scene=signal]):not([data-scene=title])";

async function snapshots(page: Page, selector: string) {
  const out: { scene: string; frame: { opacity: string; transform: string }[] }[] = [];
  for (const root of await page.locator(selector).all())
    out.push({ scene: (await root.getAttribute("data-scene"))!, frame: await frameSnapshot(root) });
  return out;
}

async function noJsSnapshots(browser: Browser, page: Page, route: string, selector: string) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const p = await ctx.newPage();
  await p.goto(route);
  const out = await snapshots(p, selector);
  await ctx.close();
  return out;
}

test("the harness reports the mode for the width", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("loads no GSAP: / fetches exactly the scripts /about fetches", async ({ page }) => {
    await page.goto("/about");
    await page.waitForTimeout(2500);
    const about = await jsResources(page);
    await page.goto("/");
    await page.waitForTimeout(2500);
    expect(await jsResources(page)).toEqual(about);
    expect(await page.locator("html").getAttribute("data-motion")).toBeNull();
  });
  test("starts no Lenis", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
  });
});

test("pins only from 768", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await expect(spacers(page)).toHaveCount(info.project.name === "w375" ? 0 : 3);
  await page.setViewportSize({ width: 767, height: 900 });
  await waitForMotion(page, "mobile");
  await expect(spacers(page)).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 900 });
  await waitForMotion(page, "desktop");
  await expect(spacers(page)).toHaveCount(3);
});

test("a pinned section holds still while scrolling through its pin", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const spacerTop = await page.evaluate(
    () => document.querySelector("#state-section")!.parentElement!.getBoundingClientRect().top + scrollY,
  );
  const sectionTop = async (y: number) => {
    await page.evaluate((v) => scrollTo(0, v), y);
    await page.waitForTimeout(400);
    return page.evaluate(() => document.querySelector("#state-section")!.getBoundingClientRect().top);
  };
  const a = await sectionTop(spacerTop + 200);
  const b = await sectionTop(spacerTop + 400);
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
  expect(Math.abs(a)).toBeLessThanOrEqual(1);
});

test("switching reduced motion on mid-session reverts every scene", async ({ page, browser }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.+/);
  for (const sel of [".pin-spacer", "svg.thread", ".char", ".word"]) await expect(page.locator(sel)).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  expect(await snapshots(page, "[data-scene]")).toEqual(await noJsSnapshots(browser, page, "/", "[data-scene]"));
});

test("crossing 768 rebuilds without stale pins", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForMotion(page, "desktop");
  await page.setViewportSize({ width: 767, height: 900 });
  await waitForMotion(page, "mobile");
  await expect(spacers(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 900 });
  await waitForMotion(page, "desktop");
  await expect(spacers(page)).toHaveCount(3);
  expect(await overflow(page)).toBe(false);
});

test("crossing 768 keeps the reader on the same content", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForMotion(page, "desktop");
  await page.addStyleTag({ content: "html,body{overflow-anchor:none}" }); // browser anchoring would mask the harness
  const top = () => page.evaluate(() => document.querySelector("h2#agents")!.getBoundingClientRect().top);
  await page.evaluate(() => {
    const h = document.querySelector("h2#agents")!;
    scrollTo({ top: h.getBoundingClientRect().top + scrollY - 20, behavior: "instant" });
  });
  await page.waitForTimeout(300);
  const before = await top();
  await page.setViewportSize({ width: 767, height: 900 });
  await waitForMotion(page, "mobile");
  await page.waitForTimeout(500);
  expect(Math.abs((await top()) - before)).toBeLessThan(80);
});

test("a deep link keeps its target in view", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  const warnings: string[] = [];
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  await page.goto("/#experience");
  await waitForMotion(page, "desktop");
  await page.waitForTimeout(500);
  expect(warnings.filter((w) => w.includes("failed to start"))).toEqual([]);
  await expect
    .poll(() => page.evaluate(() => document.getElementById("experience")!.getBoundingClientRect().top), { timeout: 3000 })
    .toBeGreaterThanOrEqual(0);
  const top = await page.evaluate(() => document.getElementById("experience")!.getBoundingClientRect().top);
  expect(top).toBeLessThan(900);
});

test("a deep link to #work keeps its target in view", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/#work");
  await waitForMotion(page, "desktop");
  await page.waitForTimeout(500);
  const top = await page.evaluate(() => document.getElementById("work")!.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThan(900);
});

test("a scroll while scenes mount is not pulled back to the load position", async ({ page }, info) => {
  test.skip(info.project.name !== "w375", "no pins or Lenis, so the reader's scroll is the only move");
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => scrollTo(0, 600));
    // Scroll once the hero has split its name (its mount), before the harness attaches triggers.
    const mo = new MutationObserver(() => {
      if (document.documentElement.dataset.motion || !document.querySelector("h1.name .char")) return;
      mo.disconnect();
      document.dispatchEvent(new WheelEvent("wheel", { deltaY: 1400, bubbles: true }));
      scrollTo(0, 2000);
    });
    mo.observe(document, { subtree: true, childList: true });
  });
  await page.goto("/");
  await waitForMotion(page, "mobile");
  await page.waitForTimeout(300);
  expect(Math.abs((await page.evaluate(() => scrollY)) - 2000)).toBeLessThan(50);
});

test("a reload mid-page keeps the same content in view", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  const headingAt = () =>
    page.evaluate(() => {
      const h = [...document.querySelectorAll("main h2")].find((e) => e.getBoundingClientRect().bottom > 0)!;
      return { id: h.id, top: Math.round(h.getBoundingClientRect().top) };
    });
  for (const heading of ["agents", "work"]) {
    await page.goto("/");
    await waitForMotion(page, "desktop");
    await page.evaluate((id) => document.getElementById(id)!.scrollIntoView(), heading);
    await page.waitForTimeout(600);
    await page.reload();
    await waitForMotion(page, "desktop");
    await page.waitForTimeout(600);
    const after = await headingAt();
    expect(after.id).toBe(heading);
    expect(after.top).toBeGreaterThanOrEqual(-5);
    expect(after.top).toBeLessThan(900);
  }
});

test("a height-only resize re-decides pin versus inline", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const tall = await page.evaluate(() => [...document.querySelectorAll("main section")].filter((s) => (s as HTMLElement).offsetHeight > 504).length);
  expect(tall).toBeGreaterThan(0);
  await expect(spacers(page)).not.toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect
    .poll(() => spacers(page).evaluateAll((els) => els.filter((e) => (e.firstElementChild as HTMLElement).offsetHeight > 504).length), { timeout: 3000 })
    .toBe(0);
  expect(await overflow(page)).toBe(false);
});

test("a short viewport scrubs tall sections inline", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const heights = await spacers(page).evaluateAll((els) => els.map((e) => (e.firstElementChild as HTMLElement).offsetHeight));
  for (const h of heights) expect(h).toBeLessThanOrEqual(504);
  expect(await overflow(page)).toBe(false);
});

test("a failed harness load leaves the still frames", async ({ page }) => {
  await page.route("**/harness*.js", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off", { timeout: 10_000 });
  for (const f of await page.locator("[data-scene]").all()) {
    await expect(f).toBeVisible();
    await expect(f).toHaveAttribute("data-frame", "final");
  }
  await expect(spacers(page)).toHaveCount(0);
});

test("scrolled-past scenes rest on their still frames", async ({ page, browser }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await scrollThrough(page);
  expect(await snapshots(page, animated)).toEqual(await noJsSnapshots(browser, page, "/", animated));
});

test("report layout writes while scrolling", async ({ page }, info) => {
  for (const route of ["/", "/agents", ...(firstWork ? [`/work/${firstWork}`] : [])]) {
    await page.goto(route);
    await waitForMotion(page, modeOf(info.project.name));
    const result = await layoutWrites(page, () => scrollThrough(page));
    const record = { route, project: info.project.name, ...result };
    await test.info().attach("layout-writes", { body: JSON.stringify(record), contentType: "application/json" });
    mkdirSync("test-results", { recursive: true });
    appendFileSync("test-results/layout-writes.json", JSON.stringify(record) + "\n");
  }
});

test.describe("Lenis", () => {
  test("runs only on desktop with a fine pointer", async ({ page }, info) => {
    await page.goto("/");
    await waitForMotion(page, modeOf(info.project.name));
    if (info.project.name !== "w375") await expect(page.locator("html")).toHaveClass(/lenis/);
    else await expect(page.locator("html")).not.toHaveClass(/lenis/);
  });
  test("stays off on a touch device at desktop width", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, isMobile: true, baseURL: baseURL! });
    const page = await ctx.newPage();
    await page.goto("/");
    await waitForMotion(page, "desktop");
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    await ctx.close();
  });
  test("keyboard scrolling and the focus rule work with Lenis", async ({ page }, info) => {
    test.skip(info.project.name !== "w1440");
    await page.goto("/");
    await waitForMotion(page, "desktop");
    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
    await page.keyboard.press("End");
    await expect
      .poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2), { timeout: 5000 })
      .toBe(true);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    const link = page.locator(".career .wide .band").first();
    await link.focus();
    await expect
      .poll(
        async () => {
          const box = await link.boundingBox();
          return !!box && box.y >= 0 && box.y + box.height <= 900;
        },
        { timeout: 1000 },
      )
      .toBe(true);
  });
});

test("nothing moves once scrolling stops", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  await scrollThrough(page);
  const first = await snapshots(page, animated);
  await page.waitForTimeout(500);
  expect(await snapshots(page, animated)).toEqual(first);
});
