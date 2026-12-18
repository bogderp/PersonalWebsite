import { expect, type Locator, type Page, READY, test } from "./fixtures";
import { afterFrames, stubStatus } from "./helpers/api";
import { beatAt, domIndex } from "./helpers/beats";
import { expectLoadedOnce, trackLoads } from "./helpers/loads";

const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: READY });

async function toBeat(beat: Locator) {
  await beat.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY));
  await expect.poll(() => beat.evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: READY }).toBeLessThanOrEqual(4);
}

async function expectClickable(page: Page, link: Locator, href: RegExp, opensDialog = false) {
  await link.scrollIntoViewIfNeeded();
  const box = (await link.boundingBox())!;
  const top = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest("a")?.getAttribute("href") ?? null,
    [box.x + box.width / 2, box.y + box.height / 2],
  );
  expect(top, "the link, not the canvas, is under its centre").toMatch(href);
  await link.click();
  if (opensDialog) {
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
  } else await expect(page).toHaveURL(href);
}

test.describe("now and how I work formations @both", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
  });

  test("the ask beat's send button stays above the canvas and opens /ask", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const beat = page.locator("article.beat:has(.ask-invite)");
    await toBeat(beat);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-beat", await domIndex(beat), { timeout: READY });
    const camera = await beat.getAttribute("data-camera");
    if (camera) await expect(page.locator("canvas#particles")).toHaveAttribute("data-camera", camera, { timeout: READY });
    await expect(page.locator("canvas#particles")).toHaveAttribute("aria-hidden", "true", { timeout: READY });
    const send = beat.locator(".ask-invite form[data-ask-form] button[type='submit']");
    await send.scrollIntoViewIfNeeded();
    const box = (await send.boundingBox())!;
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.getAttribute("type") ?? null,
      [box.x + box.width / 2, box.y + box.height / 2],
    );
    expect(hit, "the button, not the canvas, is under its centre").toBe("submit");
    await beat.locator(".ask-invite input[name='q']").fill("What do you build?");
    await send.click();
    await expect(page).toHaveURL(/\/ask\?q=What/);
  });

  test("the built beat's more-link to /agents is clickable over the canvas", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const beat = page.locator('article.beat:has(a.more[href="/agents"])').first();
    await toBeat(beat);
    await expectClickable(page, beat.locator('a.more[href="/agents"]'), /\/agents(\?|$)/);
  });

  test("scrolling the stage beats builds each agent-paths key once", async ({ page }) => {
    await trackLoads(page);
    await page.goto("/");
    await ready(page);
    const wide = page.locator('article.beat[data-formation="agent-paths"]');
    // A two-up group builds one composite key (--g<kind>); a phone deck builds a card's key only once it is swiped to.
    const keys = await wide.evaluateAll((els) =>
      els.map((e) => {
        const d = (e as HTMLElement).dataset;
        return `agent-paths${d.focus ? `--f${d.focus}` : ""}${d.group ? `--g${d.group}` : ""}`;
      }),
    );
    // Content indexes, since regrouping reorders the DOM under a live locator.
    const own = page.locator('article[data-formation="agent-paths"]:not([data-group])');
    const ids = await own.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.beat!));
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) {
      const beat = beatAt(page, Number(id));
      await toBeat(beat);
      if (await beat.evaluate((el) => el.classList.contains("deck-card"))) {
        const at = await beat.evaluate((el) => [...el.parentElement!.children].indexOf(el));
        await beat.evaluate((el, i) => el.closest("section.deck")!.querySelectorAll<HTMLElement>(".deck-dots button")[i]!.click(), at);
      }
      await afterFrames(page, 10);
    }
    await expectLoadedOnce(page, keys);
  });
});

test.describe("ask beat dim @both", () => {
  // Particles' distance from the cleared ground, summed over the canvas.
  async function ink(page: Page, url: string) {
    await page.goto(url);
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-settled", "1", { timeout: READY });
    return page.evaluate(() => {
      const src = document.querySelector<HTMLCanvasElement>("#particles")!;
      const c = document.createElement("canvas");
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(src, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i]! - d[0]!) + Math.abs(d[i + 1]! - d[1]!) + Math.abs(d[i + 2]! - d[2]!);
      return s;
    });
  }

  test("the ask camera quiets the field behind its copy", async ({ page }) => {
    const base = `/dev/particles?f=agents&still=1&clock=fixed&size=64`;
    const plain = await ink(page, base);
    const asked = await ink(page, `${base}&camera=ask`);
    expect(asked, `ask ${asked} vs plain ${plain}`).toBeLessThan(plain * 0.75);
  });
});
