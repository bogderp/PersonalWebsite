import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";
import { domIndex } from "./helpers/beats";
import { cellPivots } from "../../src/particles/cells";

const FIRST = 60_000;
const canvas = (page: Page) => page.locator("canvas#particles");
type Api = { turnOf(i: number, cell?: number): number };
// A model's own drag: its yaw less the shared spin every model of the screen carries.
const own = (page: Page, beat: number, cell: number) =>
  page.evaluate(([b, c]) => {
    const api = (window as unknown as { __particles: Api }).__particles;
    return api.turnOf(b, c) - api.turnOf(b);
  }, [beat, cell] as const);

// Stairs (group 5) is the default ?trio= layout; its first slot sits top left, outside the old right-hand drag region.
const CASES = [
  { name: "trio", sel: 'article[data-group="trio"][data-formation="pillars"]', group: 5, cell: 0 },
  { name: "duo", sel: 'article[data-group="duo"][data-formation="factory"]', group: 2, cell: 1 },
];

test.describe("two-up drag @both", () => {
  test.skip(({ viewport }) => viewport!.width < 1024, "two-up grids are the desktop layout");

  for (const c of CASES) {
    test(`dragging one model of a ${c.name} turns only that model`, async ({ page }) => {
      await stubStatus(page);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
      const screen = page.locator(c.sel);
      await screen.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
      const beat = Number(await domIndex(screen));
      await expect(canvas(page)).toHaveAttribute("data-beat", String(beat));
      await expect(screen).toHaveAttribute("data-draggable", "1");
      await page.waitForTimeout(600);
      const box = (await screen.locator(".two-grid").boundingBox())!;
      const pivots = cellPivots(c.group);
      const [gx, gy] = pivots[c.cell]!;
      const x = box.x + ((gx + 8) / 16) * box.width, y = box.y + ((4.5 - gy) / 9) * box.height;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 220, y, { steps: 12 });
      await page.mouse.up();
      await expect.poll(() => own(page, beat, c.cell)).toBeGreaterThan(0.5);
      for (let k = 0; k < pivots.length; k++) if (k !== c.cell) expect(await own(page, beat, k)).toBe(0);
    });
  }
});
