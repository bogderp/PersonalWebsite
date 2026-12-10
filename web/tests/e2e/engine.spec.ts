import { expect, test, type Page } from "@playwright/test";

const URL = "/dev/particles?f=placeholder&still=1&clock=fixed";

// The dev page keeps its drawing buffer, so the canvas can be sampled after the frame.
async function centreBox(page: Page) {
  return page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>("#particles")!;
    const c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0);
    const half = 24;
    const x = Math.floor(c.width / 2) - half;
    const y = Math.floor(c.height / 2) - half;
    const d = ctx.getImageData(x, y, half * 2, half * 2).data;
    const corner = ctx.getImageData(1, 1, 1, 1).data;
    const px: number[][] = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i]!, d[i + 1]!, d[i + 2]!]);
    return { px, ground: [corner[0]!, corner[1]!, corner[2]!] };
  });
}
const lum = (c: number[]) => c[0]! + c[1]! + c[2]!;

test("draws the placeholder on GPU sim", async ({ page }) => {
  await page.goto(`${URL}&theme=dark`);
  const canvas = page.locator("#particles");
  await expect(canvas).toHaveAttribute("data-sim", "gpu", { timeout: 60_000 });
  await expect(canvas).toHaveAttribute("data-settled", "1", { timeout: 60_000 });
  expect(Number(await canvas.getAttribute("data-frames"))).toBeGreaterThan(0);
  const { px, ground } = await centreBox(page);
  expect(ground).toEqual([8, 8, 12]);
  expect(px.some((c) => lum(c) > lum(ground) + 12)).toBe(true);
});

test("software GL starts at the lowest level", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, p: number) {
      return p === 0x1f01 || p === 0x9246 ? "Google SwiftShader" : orig.call(this, p);
    } as typeof orig;
  });
  await page.goto(URL);
  const canvas = page.locator("#particles");
  await expect(canvas).toHaveAttribute("data-level", "4", { timeout: 60_000 });
  await expect(canvas).toHaveAttribute("data-renderer", "software", { timeout: 60_000 });
});

test("no float render targets falls back to the static renderer", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
      return name === "EXT_color_buffer_float" ? null : (orig as (n: string) => unknown).call(this, name);
    } as typeof orig;
  });
  await page.goto(`${URL}&theme=dark`);
  const canvas = page.locator("#particles");
  await expect(canvas).toHaveAttribute("data-sim", "static", { timeout: 60_000 });
  await expect(canvas).toHaveAttribute("data-settled", "1", { timeout: 60_000 });
  const { px, ground } = await centreBox(page);
  expect(px.some((c) => lum(c) > lum(ground) + 12)).toBe(true);
});

test("no WebGL2 reports the failure without throwing to the console", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto(URL);
  await expect(page.locator("html")).toHaveAttribute("data-gl", "off", { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test("light theme draws dark ink on the light ground", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(URL);
  const canvas = page.locator("#particles");
  await expect(canvas).toHaveAttribute("data-theme", "light", { timeout: 60_000 });
  await expect(canvas).toHaveAttribute("data-settled", "1", { timeout: 60_000 });
  const { px, ground } = await centreBox(page);
  expect(ground).toEqual([245, 243, 238]);
  expect(px.some((c) => lum(c) < lum(ground) - 60)).toBe(true);
});

test("every mode compiles and each dispersion stays bounded and returns", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/dev/particles?f=modes&still=1&clock=fixed&theme=dark");
  await expect(page.locator("#particles")).toHaveAttribute("data-sim", "gpu", { timeout: 60_000 });
  await expect(page.locator("#particles")).toHaveAttribute("data-settled", "1", { timeout: 60_000 });
  const dev = (d: number, frames: number) =>
    page.evaluate(
      ([disp, n]) => {
        const w = window as unknown as {
          __dev: { engine: { readState(): Float32Array; count: number }; run(f: number, dt: number, d: number): void };
        };
        w.__dev.run(n!, 1 / 20, disp!);
        const s = w.__dev.engine.readState().subarray(0, w.__dev.engine.count * 4);
        const dist: number[] = [];
        let finite = true;
        let max = 0;
        for (let i = 0; i < s.length; i += 4) {
          const x = s[i]!, y = s[i + 1]!, z = s[i + 2]!;
          if (!Number.isFinite(x + y + z)) finite = false;
          max = Math.max(max, Math.abs(x), Math.abs(y), Math.abs(z));
          dist.push(Math.hypot(x, y, z));
        }
        dist.sort((a, b) => a - b);
        return { finite, max, median: dist[dist.length >> 1]! };
      },
      [d, frames] as const,
    );
  const home = await dev(0, 60);
  expect(home.finite).toBe(true);
  for (const d of [1, 2, 3]) {
    const away = await dev(d, 60);
    expect(away.finite).toBe(true);
    expect(away.max).toBeLessThan(60);
    const back = await dev(0, 80);
    expect(back.median).toBeCloseTo(home.median, 0);
  }
});

test("an unknown formation id is reported, not silently replaced", async ({ page }) => {
  await page.goto("/dev/particles?f=nope&still=1&clock=fixed");
  await expect(page.locator("#dev-notice")).toContainText('Unknown formation "nope"', { timeout: 60_000 });
  await expect(page.locator("#particles")).toHaveAttribute("data-unknown-formation", "nope", { timeout: 60_000 });
});
