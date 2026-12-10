import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { serveDist } from "./helpers/cdn";

const slugOf = async (page: Page) =>
  (await page.locator("#work-section h3 a").first().getAttribute("href"))!
    .split("/")
    .pop()!;

async function names(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n !== "none"),
  );
}

test("a feature title and its page heading share a transition name", async ({
  page,
}) => {
  await page.goto("/");
  const slug = await slugOf(page);
  expect(
    await page
      .locator("#work-section h3")
      .first()
      .evaluate((e) => getComputedStyle(e).viewTransitionName),
  ).toBe(`work-title-${slug}`);
  await page.goto(`/work/${slug}`);
  expect(
    await page
      .locator("h1")
      .evaluate((e) => getComputedStyle(e).viewTransitionName),
  ).toBe(`work-title-${slug}`);
});

test("a feature visual and its page visual share a transition name", async ({
  page,
}) => {
  await page.goto("/");
  const slug = await slugOf(page);
  expect(
    await page
      .locator("#work-section .visual")
      .first()
      .evaluate((e) => getComputedStyle(e).viewTransitionName),
  ).toBe(`work-visual-${slug}`);
  await page.goto(`/work/${slug}`);
  expect(
    await page
      .locator(".visual svg")
      .evaluate((e) => getComputedStyle(e).viewTransitionName),
  ).toBe(`work-visual-${slug}`);
});

test("transition names are unique on every route", async ({ page }) => {
  await page.goto("/");
  const hrefs = await page
    .locator("#work-section h3 a")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  for (const route of ["/", ...hrefs]) {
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
  await page.locator("#work-section h3 a").first().click();
  await page.waitForURL(`**/work/${slug}`);
  await page.waitForFunction(
    () => (window as unknown as { __vt?: Record }).__vt?.animations !== -1,
  );
  return page.evaluate(() => (window as unknown as { __vt: Record }).__vt);
}

// Served from a cache-friendly server: see helpers/cdn.ts for why `astro preview` is unfit here.
test.describe("runtime", () => {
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

test("prose headings match the heading roles", async ({ page }) => {
  await page.goto("/");
  const read = (e: Element) => {
    const s = getComputedStyle(e);
    return [s.fontSize, s.lineHeight, s.fontStretch];
  };
  const role = await page.locator("main h2").first().evaluate(read);
  const slug = await slugOf(page);
  await page.goto(`/work/${slug}`);
  const h2 = page.locator(".prose h2").first();
  test.skip((await h2.count()) === 0, "no prose h2 in this content");
  expect(await h2.evaluate(read)).toEqual(role);
});
