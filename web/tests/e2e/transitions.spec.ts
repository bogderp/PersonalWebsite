import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serveDist } from "./helpers/cdn";

const workDir = fileURLToPath(
  new URL(
    `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}/work/`,
    import.meta.url,
  ),
);
const slugs = readdirSync(workDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => f.replace(/\.md$/, ""));
// The home no longer features work; Task 12 re-adds the feature-to-page tests from /about.
const slugOf = async (_page: Page) => slugs[0]!;

async function names(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n !== "none"),
  );
}

test("transition names are unique on every route @both", async ({ page }) => {
  for (const route of ["/", ...slugs.map((s) => `/work/${s}`)]) {
    await page.goto(route);
    const all = await names(page);
    expect(new Set(all).size, route).toBe(all.length);
  }
});

type Record = { has: boolean; animations: number };

const record = () => {
  const w = window as unknown as { __vt: Record };
  w.__vt = { has: false, animations: -1 };
  addEventListener("pagereveal", (e) => {
    const vt = (
      e as unknown as { viewTransition: { ready: Promise<void> } | null }
    ).viewTransition;
    w.__vt.has = vt !== null;
    if (vt) {
      void vt.ready.then(
        () => {
          w.__vt.animations = document.getAnimations().length;
        },
        () => {
          w.__vt.animations = -2;
        },
      );
    } else w.__vt.animations = -2;
  });
};

async function navigate(page: Page, base: string): Promise<Record> {
  await page.goto(`${base}/`);
  const slug = await slugOf(page);
  await page.addInitScript(record);
  // No page links to a case study until Task 12 rehomes the featured work, so inject a link.
  // A view transition needs the source page to have painted; two frames make sure it has.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate((s) => {
    const a = document.createElement("a");
    a.href = `/work/${s}`;
    document.body.append(a);
    a.click();
  }, slug);
  await page.waitForURL(`**/work/${slug}`);
  await page.waitForFunction(
    () => (window as unknown as { __vt?: Record }).__vt?.animations !== -1,
  );
  return page.evaluate(() => (window as unknown as { __vt: Record }).__vt);
}

// Served from a cache-friendly server: see helpers/cdn.ts for why `astro preview` is unfit here.
test.describe("runtime @both", () => {
  let cdn: Awaited<ReturnType<typeof serveDist>>;
  test.beforeAll(async () => {
    cdn = await serveDist();
  });
  test.afterAll(async () => {
    await cdn.close();
  });

  test("navigating to a case study runs a view transition", async ({ page }) => {
    const vt = await navigate(page, cdn.url);
    expect(vt.has).toBe(true);
    expect(vt.animations).toBeGreaterThan(0);
  });

  test("reduced motion keeps the swap but runs no animation", async ({
    browser,
  }, info: TestInfo) => {
    const ctx = await browser.newContext({
      reducedMotion: "reduce",
      viewport: info.project.use.viewport!,
    });
    const page = await ctx.newPage();
    const vt = await navigate(page, cdn.url);
    expect(vt.has).toBe(true);
    expect(vt.animations).toBe(0);
    await ctx.close();
  });
});

test("a feature title on /about and its page heading share a transition name @both", async ({ page }) => {
  await page.goto("/about");
  const title = page.locator('section[data-section="work"] h3 a').first();
  test.skip((await title.count()) === 0, "no featured work in this set");
  const href = (await title.getAttribute("href"))!;
  const slug = href.replace("/work/", "");
  const name = await page.locator(`section[data-section="work"] h3:has(a[href="${href}"])`).evaluate((e) => getComputedStyle(e).viewTransitionName);
  await page.goto(href);
  const heading = await page.locator("h1").evaluate((e) => getComputedStyle(e).viewTransitionName);
  expect(name).toBe(`work-title-${slug}`);
  expect(heading).toBe(name);
});

test("prose headings match the heading roles @both", async ({ page }) => {
  await page.goto("/");
  const read = (e: Element) => {
    const s = getComputedStyle(e);
    return [s.fontSize, s.lineHeight, s.fontStretch];
  };
  const role = await page.locator("main h2.t-heading").first().evaluate(read);
  const slug = await slugOf(page);
  await page.goto(`/work/${slug}`);
  const h2 = page.locator(".prose h2").first();
  test.skip((await h2.count()) === 0, "no prose h2 in this content");
  expect(await h2.evaluate(read)).toEqual(role);
});
