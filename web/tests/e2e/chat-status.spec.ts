import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "./fixtures";
import { chatStatusBody, stubStatus } from "./helpers/api";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const { status } = parse(readFileSync(copyFile, "utf8")) as { status: Record<"available" | "visitor_limit" | "site_limit" | "unavailable", string> };

const flat = (s: string) => s.trim().replace(/\s+/g, " ");

test.describe("home agent status @both", () => {
  test.describe("with reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    for (const state of ["available", "visitor_limit", "site_limit", "unavailable"] as const) {
      test(`shows the ${state} line`, async ({ page }) => {
        await stubStatus(page);
        await page.route("**/api/chat/status", (r) => r.fulfill({ json: { ...chatStatusBody, state } }));
        await page.goto("/");
        const line = page.locator("p.api-status .line");
        await expect(line).toContainText(flat(status[state]));
        await expect(page.locator("p.api-status")).not.toHaveAttribute("data-pending", "");
        await expect(page.locator("p.api-status a[href='#contact']")).toHaveCount(state === "visitor_limit" || state === "site_limit" ? 1 : 0);
        await expect(page.locator("p.api-status")).toHaveAttribute("data-state", state);
        await expect(page.locator("p.api-status .dot")).toHaveAttribute("aria-hidden", "true");
      });
    }

    test("an aborted status request shows the unavailable line", async ({ page }) => {
      await stubStatus(page);
      await page.route("**/api/chat/status", (r) => r.abort());
      await page.goto("/");
      await expect(page.locator("p.api-status .line")).toContainText(flat(status.unavailable));
    });

    test("the line does not change the page's height when it lands", async ({ page }) => {
      await stubStatus(page);
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      await page.route("**/api/chat/status", async (r) => {
        await gate;
        await r.fulfill({ json: { ...chatStatusBody, state: "site_limit" } });
      });
      await page.goto("/");
      const el = page.locator("p.api-status");
      await expect(el).toHaveAttribute("data-pending", "");
      const size = () => page.evaluate(() => [document.querySelector(".api-status")!.getBoundingClientRect().height, document.documentElement.scrollHeight]);
      const before = await size();
      release();
      await expect(page.locator("p.api-status .line")).toContainText(flat(status.site_limit));
      expect(await size()).toEqual(before);
    });
  });

  test.describe("with JavaScript off", () => {
    test.use({ javaScriptEnabled: false });

    test("the line stays hidden", async ({ page }) => {
      await stubStatus(page);
      await page.goto("/");
      await expect(page.locator("p.api-status")).toHaveCount(1);
      await expect(page.locator("p.api-status")).toBeHidden();
    });
  });
});

test("the reach link on /me opens the contact dialog @both", async ({ page }) => {
  await stubStatus(page);
  await page.route("**/api/chat/status", (r) => r.fulfill({ json: { ...chatStatusBody, state: "visitor_limit" } }));
  await page.goto("/me");
  // Neither content set puts an ask beat on /me yet; the test arms itself when one does.
  test.skip((await page.locator("p.api-status").count()) === 0, "no ask beat on /me in this set");
  const link = page.locator("p.api-status a[href='#contact']");
  await expect(link).toHaveCount(1);
  await link.evaluate((a) => (a as HTMLElement).click());
  await expect(page.getByRole("dialog")).toBeVisible();
});
