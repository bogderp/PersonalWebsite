import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
const logFile = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
const eggs = (existsSync(logFile) ? (parse(readFileSync(logFile, "utf8")) as { eggs?: { id: string; teaser: string; body: string }[] }).eggs : undefined) ?? [];

test.skip(eggs.length < 2, "this content set has fewer than two eggs");

const [a, b] = eggs as [(typeof eggs)[number], (typeof eggs)[number]];
// A distinctive phrase from the body, which must never reach the page until the egg opens.
const secret = (e: (typeof eggs)[number]) => e.body.trim().split(/\s+/).slice(0, 6).join(" ");
const entry = (page: import("@playwright/test").Page, id: string) => page.locator(`[data-egg="${id}"]`);
const blur = (page: import("@playwright/test").Page, id: string) =>
  entry(page, id).locator("[data-egg-body]").evaluate((el) => getComputedStyle(el).filter);

test.beforeEach(async ({ context }) => context.clearCookies());

test("locked eggs show the teaser, hide the body from the page, the tree and the clipboard text @both", async ({ page, request }) => {
  const html = await (await request.get("/making-of")).text();
  for (const e of eggs) expect(html).not.toContain(secret(e));
  await page.goto("/making-of");
  for (const e of eggs) {
    await expect(entry(page, e.id).getByRole("heading", { name: e.teaser })).toBeVisible();
    const body = entry(page, e.id).locator("[data-egg-body]");
    await expect(body).toHaveAttribute("aria-hidden", "true");
    await expect(body).toHaveAttribute("inert", "");
    expect(await blur(page, e.id)).toContain("blur");
    expect(await body.evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
    expect(await body.innerText()).not.toContain(secret(e));
  }
  expect(await page.locator("main").innerText()).not.toContain(secret(a));
});

test("confirming reveals only that egg and remembers it as revealed, not found @both", async ({ page }) => {
  await page.goto("/making-of");
  const dialog = page.getByRole("dialog");
  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(`This spoils the egg “${a.teaser}”`);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await blur(page, a.id)).toContain("blur");

  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await dialog.getByRole("button", { name: "Keep hidden" }).click();
  expect(await blur(page, a.id)).toContain("blur");

  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await dialog.getByRole("button", { name: "Show", exact: true }).click();
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "open");
  await expect(entry(page, a.id).locator("[data-egg-body]")).toContainText(secret(a));
  await expect.poll(() => blur(page, a.id)).toBe("none");
  await expect(entry(page, b.id)).toHaveAttribute("data-state", "locked");
  expect(await entry(page, b.id).locator("[data-egg-body]").innerText()).not.toContain(secret(b));
  expect(await page.evaluate(() => [localStorage.getItem("eggs-revealed"), localStorage.getItem("eggs-found")])).toEqual([JSON.stringify([a.id]), null]);

  await page.reload();
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "open");
  await expect(entry(page, b.id)).toHaveAttribute("data-state", "locked");
});

test("an egg the visitor found renders unblurred and the others stay locked @both", async ({ page }) => {
  await page.addInitScript((id) => localStorage.setItem("eggs-found", JSON.stringify([id])), b.id);
  await page.goto("/making-of");
  await expect(entry(page, b.id)).toHaveAttribute("data-state", "open");
  await expect(entry(page, b.id).locator("[data-egg-body]")).toContainText(secret(b));
  await expect.poll(() => blur(page, b.id)).toBe("none");
  await expect(entry(page, b.id).getByRole("button", { name: /reveal/i })).toHaveCount(0);
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "locked");
});

test("reduced motion drops the blur transition @both", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/making-of");
  const t = await entry(page, a.id).locator("[data-egg-body]").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(t).toBe("0s");
});

test("axe is clean with the dialog open @both", async ({ page }) => {
  await page.goto("/making-of");
  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
