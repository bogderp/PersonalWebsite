import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const site = parse(readFileSync(join(contentDir, set, "site.yaml"), "utf8")) as {
  name: string;
  tagline: string;
};

const statusBody = {
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
};

test("light turns green when the API answers", async ({ page }) => {
  await page.route("**/api/status", (route) => route.fulfill({ json: statusBody }));
  await page.goto("/");
  await expect(page.locator("[data-andon]")).toHaveAttribute("data-andon", "green");
  await expect(page.getByText("API status: ok")).toBeVisible();
});

test("light turns red when the API is down", async ({ page }) => {
  await page.route("**/api/status", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("[data-andon]")).toHaveAttribute("data-andon", "red");
  await expect(page.getByText("API status: down")).toBeVisible();
});

test("a slow API shows amber", async ({ page }) => {
  await page.route("**/api/status", async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    await route.fulfill({ json: statusBody });
  });
  await page.goto("/");
  await expect(page.locator("[data-andon]")).toHaveAttribute("data-andon", "amber");
  await expect(page.getByText("API status: slow")).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the light reads 'API status: checking' and home copy is intact", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("API status: checking")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(site.name);
    await expect(page.getByText(site.tagline)).toBeVisible();
  });
});
