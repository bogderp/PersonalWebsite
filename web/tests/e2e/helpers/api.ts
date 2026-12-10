import type { Page } from "@playwright/test";

export const statusBody = {
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
};

// CI has no API behind the preview proxy; an unstubbed andon fetch logs a 502 console error.
export async function stubStatus(page: Page) {
  await page.route("**/api/status", (route) => route.fulfill({ json: statusBody }));
}
