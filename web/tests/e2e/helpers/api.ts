import type { Page } from "@playwright/test";

export const statusBody = {
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
};

// CI has no API behind the preview proxy; an unstubbed andon fetch logs a 502 console error.
// The show runs on the wall clock (~17% of the time) and holds the tour camera, so a spec that
// isn't about it boots with fireworks=off unless its URL names a value.
export async function stubStatus(page: Page) {
  await page.addInitScript(() => {
    const u = new URL(location.href);
    if (u.pathname.startsWith("/dev/") || u.searchParams.has("fireworks")) return;
    u.searchParams.set("fireworks", "off");
    window.history.replaceState(window.history.state, "", u);
  });
  await page.route("**/api/status", (route) => route.fulfill({ json: statusBody }));
}
