import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const hasPdf = existsSync(join(contentDir, set, "resume.pdf"));
const routes = ["/", "/about", "/agents", "/no-such-page"];

test("/resume.pdf is a PDF", async ({ request }) => {
  test.skip(!hasPdf, "this set has no resume.pdf");
  const r = await request.get("/resume.pdf");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  expect((await r.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("the header links the resume", async ({ page }) => {
  test.skip(!hasPdf, "this set has no resume.pdf");
  await page.goto("/about");
  await expect(page.locator("header.site-header").getByRole("link", { name: "Resume" })).toHaveAttribute(
    "href",
    "/resume.pdf",
  );
});

test("/resume.pdf is 404 and no page links it @real", async ({ page, request }) => {
  test.skip(hasPdf, "this set has a resume.pdf");
  expect((await request.get("/resume.pdf")).status()).toBe(404);
  for (const path of routes) {
    await page.goto(path);
    await expect(page.locator('a[href$="resume.pdf"]')).toHaveCount(0);
  }
});

test("pages carry no mailto link", async ({ page }) => {
  for (const path of routes) {
    await page.goto(path);
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  }
});
