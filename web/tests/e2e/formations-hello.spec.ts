import { expect, test, type Page } from "@playwright/test";
import { afterFrames, stubStatus } from "./helpers/api";
import { SETTLE, SETTLE_TEST } from "./settle";

const FIRST = 60_000;

// Screenshot of the canvas alone (all other elements hidden), as {x,y} of its brightest pixels.
async function brightest(page: Page) {
  await page.addStyleTag({ content: "body *{visibility:hidden!important} canvas#particles{visibility:visible!important}" });
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    const lum = (i: number) => d[i]! + d[i + 1]! + d[i + 2]!;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) max = Math.max(max, lum(i));
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < d.length; i += 4) if (lum(i) >= max * 0.6) pts.push({ x: (i / 4) % bmp.width, y: Math.floor(i / 4 / bmp.width) });
    return { max, pts };
  }, png);
}

async function insideH1(page: Page, pts: { x: number; y: number }[]) {
  const box = await page.evaluate(() => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const span of document.querySelectorAll("h1 span")) {
      const range = document.createRange();
      range.selectNodeContents(span);
      const q = range.getBoundingClientRect();
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    return { l, t, r, b, h: innerHeight };
  });
  // The skyline backdrop fills the lower viewport; only the dots above it are the name.
  pts = pts.filter((p) => p.y < box.h * 0.6);
  expect(pts.length).toBeGreaterThan(20);
  const mx = (box.r - box.l) * 0.1;
  const my = (box.b - box.t) * 0.1;
  const inside = pts.filter((p) => p.x >= box.l - mx && p.x <= box.r + mx && p.y >= box.t - my && p.y <= box.b + my);
  return inside.length / pts.length;
}

test.describe("hello formations @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
    await page.emulateMedia({ colorScheme: "dark" });
  });

  test("the name forms over the h1", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await afterFrames(page, 60);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-beat", "0");
    // The h1 is hidden while the dots draw the name, so the canvas must hold it.
    await expect.poll(() => page.locator("h1").evaluate((e) => getComputedStyle(e).opacity), { timeout: 20_000 }).toBe("0");
    // Polled, not a fixed wait: under CPU drawing the dots are still gathering a second after the h1 hides.
    await expect.poll(async () => {
      const { max, pts } = await brightest(page);
      return max > 0 && pts.length > 20 ? insideH1(page, pts) : 0;
    }, { timeout: 15_000, intervals: [250] }).toBeGreaterThanOrEqual(0.9);
  });

  test("roots loads its data once", async ({ page }) => {
    test.setTimeout(SETTLE_TEST);
    const bins: string[] = [];
    page.on("request", (r) => {
      if (/roots[^/]*\.bin(\?|$)/.test(new URL(r.url()).pathname + new URL(r.url()).search)) bins.push(r.url());
    });
    await page.goto("/dev/particles?f=roots&still=1&clock=fixed");
    await expect(page.locator("canvas")).toHaveAttribute("data-settled", "1", { timeout: SETTLE });
    await expect(page.locator("canvas")).not.toHaveAttribute("data-fallback", "1");
    expect(bins).toHaveLength(1);
  });
});
