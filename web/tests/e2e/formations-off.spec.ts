import { expect, type Page, READY, test } from "./fixtures";
import { stubStatus } from "./helpers/api";

const OFF = ["games", "snowboard", "music"] as const;

async function toBeat(page: Page, id: string) {
  const beat = page.locator(`article.beat[data-formation="${id}"]`).first();
  await beat.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
  await expect.poll(() => beat.evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: READY }).toBeLessThanOrEqual(4);
}

test.describe("off the clock formations @both", () => {
  test("each beat loads its formation with no page error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await stubStatus(page);
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __builds: string[] }).__builds = seen;
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, m: { id?: string }, ...rest: never[]) {
        if (m && typeof m === "object" && m.id) seen.push(m.id);
        return (post as (...a: unknown[]) => void).call(this, m, ...rest);
      } as typeof post;
    });
    await page.goto("/");
    const IDS = (
      await page.locator("article.beat").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.formation ?? ""))
    ).filter((f) => (OFF as readonly string[]).includes(f));
    test.skip(IDS.length === 0, "content has no off-the-clock beats");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });
    for (const id of IDS) {
      await toBeat(page, id);
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __builds: string[] }).__builds), { timeout: READY })
        .toContain(id);
    }
    expect(errors).toEqual([]);
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on");
  });
});
