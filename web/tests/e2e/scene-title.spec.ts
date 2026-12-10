import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { frameSnapshot, scrollThrough, waitForMotion } from "./helpers/motion";

const TITLE = '#work-section [data-scene="title"]';
const modeOf = (name: string) => (name === "w375" ? "mobile" : "desktop");
const lastWordY = (page: Page) =>
  page
    .locator(TITLE)
    .first()
    .locator(".word")
    .last()
    .evaluate((w) => new DOMMatrix(getComputedStyle(w).transform).m42);
const linkBoxes = (page: Page) =>
  page.locator(`${TITLE} a`).evaluateAll((as) =>
    as.map((a) => {
      const r = a.getBoundingClientRect();
      return [r.width, r.height];
    }),
  );

test("each feature title link keeps one accessible name", async ({
  page,
}, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  for (const h of await page.locator(TITLE).all()) {
    const title = (await h.textContent())!.replace(/\s+/g, " ").trim();
    await expect(h.getByRole("link", { name: title, exact: true })).toHaveCount(
      1,
    );
    expect(await h.locator(".word").count()).toBeGreaterThan(0);
    expect(
      await h
        .locator(".word")
        .evaluateAll((ws) =>
          ws.every((w) => w.closest("[aria-hidden='true']")),
        ),
    ).toBe(true);
  }
});

test("title words rise in order and rest on the still frame", async ({
  page,
  browser,
}, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  expect(await lastWordY(page)).toBeGreaterThan(0);
  await scrollThrough(page);
  const after = await frameSnapshot(page.locator(TITLE).first());
  const boxes = await linkBoxes(page);

  const off = await browser.newContext({
    javaScriptEnabled: false,
    viewport: page.viewportSize()!,
  });
  const plain = await off.newPage();
  await plain.goto(new URL("/", info.project.use.baseURL).toString());
  const still = await frameSnapshot(plain.locator(TITLE).first());
  const stillBoxes = await linkBoxes(plain);
  await off.close();
  // Split nodes exist only with JS; the root and every split node must rest untransformed.
  expect(after[0]).toEqual(still[0]);
  expect(after.every((n) => n.opacity === "1" && n.transform === "none")).toBe(
    true,
  );
  expect(boxes).toHaveLength(stillBoxes.length);
  boxes.forEach((b, i) =>
    b.forEach((v, j) =>
      expect(Math.abs(v - stillBoxes[i]![j]!)).toBeLessThanOrEqual(0.5),
    ),
  );
});

test("split titles keep axe clean", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const { start, end } = await page
    .locator(TITLE)
    .first()
    .evaluate((el) => {
      const top = el.getBoundingClientRect().top + scrollY;
      return { start: top - innerHeight * 0.85, end: top - innerHeight * 0.35 };
    });
  for (const y of [start, (start + end) / 2, end]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(800);
    const results = await new AxeBuilder({ page })
      .include("#work-section")
      .analyze();
    expect(results.violations).toEqual([]);
  }
});

test("a focused title link is in view at full size", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  await page.locator(`${TITLE} a`).first().focus();
  await page.waitForTimeout(1000);
  await expect(page.locator(`${TITLE} a`).first()).toBeInViewport();
  expect(await lastWordY(page)).toBe(0);
});

test("a mouse click on a feature title link navigates", async ({ page }, info) => {
  await page.goto("/");
  await waitForMotion(page, modeOf(info.project.name));
  const link = page.locator(`${TITLE} a`).first();
  const href = await link.getAttribute("href");
  await link.click();
  await page.waitForURL(`**${href}`);
});

test("a right-click does not swallow the next keyboard focus scroll", async ({ page }, info) => {
  test.skip(info.project.name !== "w1440");
  await page.goto("/");
  await waitForMotion(page, "desktop");
  const links = page.locator(`${TITLE} a`);
  test.skip((await links.count()) < 2, "needs two titles");
  await links.first().click({ button: "right" });
  await page.keyboard.press("Tab");
  await expect.poll(async () => (await links.nth(1).boundingBox())!.y, { timeout: 5000 }).toBeLessThan(450);
});

for (const width of [1024, 375]) {
  test(`a touch tap on a feature title link navigates at ${width}`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true, isMobile: width < 768, baseURL: baseURL! });
    const page = await ctx.newPage();
    await page.goto("/");
    await waitForMotion(page, width < 768 ? "mobile" : "desktop");
    const link = page.locator(`${TITLE} a`).first();
    const href = await link.getAttribute("href");
    await link.tap();
    await page.waitForURL(`**${href}`);
    await ctx.close();
  });
}

test("reduced motion and no JS leave titles unsplit", async ({
  browser,
}, info) => {
  for (const opts of [
    { reducedMotion: "reduce" as const },
    { javaScriptEnabled: false },
  ]) {
    const ctx = await browser.newContext({
      ...opts,
      viewport: info.project.use.viewport!,
      baseURL: info.project.use.baseURL!,
    });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.waitForTimeout(500);
    expect(await page.locator(`${TITLE} .word`).count()).toBe(0);
    for (const h of await page.locator(TITLE).all()) {
      expect((await h.locator("a").textContent())!.trim()).toBe(
        (await h.textContent())!.trim(),
      );
    }
    await ctx.close();
  }
});
