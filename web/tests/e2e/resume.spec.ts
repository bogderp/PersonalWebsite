import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { parse } from "yaml";
import { findPrivateData } from "../../src/lib/privacy";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as {
  name: string;
  contact: { email: string; github: string };
};

test("sections follow the 2024 order", async ({ page }) => {
  await page.goto("/print/resume");
  await expect(page.locator("h2")).toHaveText(["Education", "Experience", "Projects", "Skills", "Activities"]);
});

test("body sits in a single main landmark", async ({ page }) => {
  await page.goto("/print/resume");
  await expect(page.locator("main")).toHaveCount(1);
});

test("fits one US Letter page", async ({ page }) => {
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  await page.setViewportSize({ width: 720, height: 960 });
  await page.goto("/print/resume");
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(960);
});

test("carries no phone, street or ZIP", async ({ page }) => {
  await page.goto("/print/resume");
  expect(findPrivateData(await page.locator("body").innerText())).toEqual([]);
});

test("is noindex and names the owner and contacts", async ({ page }) => {
  await page.goto("/print/resume");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  const body = page.locator("body");
  await expect(body).toContainText(site.name);
  await expect(body).toContainText(site.contact.email);
  await expect(page.locator(`a[href="${site.contact.github}"]`)).toHaveCount(1);
});

test("resume.pdf is a one-page PDF", async ({ request }) => {
  const r = await request.get("/resume.pdf");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  expect((await PDFDocument.load(await r.body())).getPageCount()).toBe(1);
});
