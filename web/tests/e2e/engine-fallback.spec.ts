import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
const gl = (page: Page) => page.locator("html");
const canvas = (page: Page) => page.locator("canvas#particles");

interface Probe {
  uploads: number;
  maxDt: number;
  maxSimDt: number;
  send?(m: { lose?: boolean; stallMs?: number }): void;
}

test.describe("story engine paths @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
  });

  test("runs in a worker where OffscreenCanvas exists", async ({ page }) => {
    await page.goto("/");
    await expect(gl(page)).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await expect(canvas(page)).toHaveAttribute("data-engine", "worker");
  });

  test("without OffscreenCanvas the main-thread engine draws the story", async ({ page }) => {
    await page.addInitScript(() => {
      delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>).transferControlToOffscreen;
    });
    await page.goto("/");
    await expect(gl(page)).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await expect(canvas(page)).toHaveAttribute("data-engine", "main");
    await expect(canvas(page)).toHaveCount(1);
  });

  test("a worker chunk that fails to load falls back to the main thread", async ({ page }) => {
    let aborted = 0;
    await page.route(/engine\.worker/, (route) => {
      aborted++;
      return route.abort();
    });
    await page.goto("/");
    await expect(gl(page)).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    expect(aborted).toBeGreaterThan(0);
    await expect(canvas(page)).toHaveAttribute("data-engine", "main");
    await expect(canvas(page)).toHaveCount(1);
  });

  test("losing the worker's context turns the story off and removes the canvas", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __particlesProbe: Probe }).__particlesProbe = { uploads: 0, maxDt: 0, maxSimDt: 0 };
    });
    await page.goto("/");
    await expect(gl(page)).toHaveAttribute("data-gl", "on", { timeout: FIRST });
    await expect(canvas(page)).toHaveAttribute("data-engine", "worker");
    await page.evaluate(() => (window as unknown as { __particlesProbe: Probe }).__particlesProbe.send!({ lose: true }));
    // loseContext() waits on queued GPU work; on SwiftShader the first draw's pipeline compile queues ~5.5 s of it.
    await expect(gl(page)).toHaveAttribute("data-gl", "off", { timeout: FIRST });
    await expect(canvas(page)).toHaveCount(0);
  });
});
