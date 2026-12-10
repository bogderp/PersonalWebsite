import { expect, test, type Page } from "@playwright/test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { perfLevel } from "../../scripts/budget-lib.mjs";
import { frameSnapshot, layoutShift, scrollThrough, waitForMotion } from "./helpers/motion";

const workDir = fileURLToPath(
  new URL(
    `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`,
    import.meta.url,
  ),
);
const workRoutes = readdirSync(workDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => `/work/${f.replace(/\.md$/, "")}`);
const plain = "[data-animate]:not([data-scene=signal]):not([data-scene=title])";
const level = perfLevel(process.env.PERF_GATES);

test("@both the LCP element is prerendered hero text", async ({ page }) => {
  const server = await (await page.request.get("/")).text();
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const lcp = await page.evaluate(
    (html) =>
      new Promise<{ hero: string | null; tag: string }>((res) => {
        let last: { element?: Element } | undefined;
        new PerformanceObserver((l) => {
          last = l.getEntries().at(-1) as unknown as typeof last;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => {
          const el = last?.element;
          const hero = el?.closest(".hero h1.name")
            ? ".hero h1.name"
            : el?.matches(".hero p.tagline")
              ? ".hero p.tagline"
              : null;
          const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
          const src = hero ? new DOMParser().parseFromString(html, "text/html").querySelector(hero) : null;
          const live = hero && el ? (el.closest(hero) ?? el).textContent : null;
          const same = src?.textContent != null && live != null && norm(src.textContent) === norm(live);
          res({ hero: same ? hero : null, tag: el?.tagName ?? "none" });
        }, 300);
      }),
    server,
  );
  expect(lcp.hero, `LCP element was ${lcp.tag}`).not.toBeNull();
});

for (const r of ["/", "/agents", ...workRoutes])
  test(`@both ${r} CLS with motion while scrolling`, async ({ page }, info) => {
    await page.goto(r);
    await waitForMotion(page, info.project.name === "w375" ? "mobile" : "desktop");
    await scrollThrough(page);
    const cls = await layoutShift(page);
    await info.attach("cls", { body: String(cls), contentType: "text/plain" });
    console.log(`CLS ${info.project.name} ${r} ${cls.toFixed(4)}`);
    if (level === "error") expect(cls).toBeLessThan(0.02);
  });

test("@both first paint shows the still frames before GSAP arrives", async ({ page, browser }) => {
  // Entry scripts are the module scripts in the HTML; every other chunk waits 3 s.
  const html = await (await page.request.get("/")).text();
  const entries = new Set([...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]));
  await page.route("**/*.js", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!entries.has(path)) await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const scenes = page.locator("[data-scene]");
  expect(await scenes.count()).toBeGreaterThan(0);
  for (const s of await scenes.all()) {
    await expect(s).toBeVisible();
    await expect(s).toHaveAttribute("data-frame", "final");
  }
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);

  // signal and title are canvas/split-text scenes whose frames motion.spec covers.
  const stills = async (p: Page) => {
    const out: unknown[] = [];
    for (const root of await p.locator(plain).all()) out.push(await frameSnapshot(root));
    return out;
  };
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  const bare = await ctx.newPage();
  await bare.goto("/");
  const expected = await stills(bare);
  await ctx.close();
  expect(expected.length).toBeGreaterThan(0);
  expect(await stills(page)).toEqual(expected);
});
