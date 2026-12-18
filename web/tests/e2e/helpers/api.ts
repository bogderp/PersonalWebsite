import { expect, READY, type Page } from "../fixtures";

export const chatStatusBody = {
  state: "available",
  limits: { msg_max_chars: 600, turns_per_conv: 10, convs_per_visitor_day: 5 },
};

export const statusBody = {
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
};

// CI has no API behind the preview proxy; an unstubbed andon fetch logs a 502 console error.
// The show runs on the wall clock (~17% of the time) and holds the tour camera, so a spec that
// isn't about it boots with fireworks=off unless its URL names a value. Every boot also gets
// ?seed= (route plan, rotation, heli phase) and a 2-minute boot watchdog: the 8 s wall-clock
// give-up fires on loaded runners long before the engine is wrong (`patient: false` keeps it).
export async function stubStatus(page: Page, { seed = process.env.E2E_SEED ?? "1", patient = true } = {}) {
  await page.addInitScript(
    ([seed, patient]) => {
      if (patient) (window as unknown as { __e2e: object }).__e2e = { readyMs: 120_000 };
      const u = new URL(location.href);
      if (u.pathname.startsWith("/dev/")) return;
      if (!u.searchParams.has("seed")) u.searchParams.set("seed", seed as string);
      if (!u.searchParams.has("fireworks")) u.searchParams.set("fireworks", "off");
      window.history.replaceState(window.history.state, "", u);
    },
    [seed, patient] as const,
  );
  await page.route("**/api/status", (route) => route.fulfill({ json: statusBody }));
  await page.route("**/api/chat/status", (route) => route.fulfill({ json: chatStatusBody }));
}

/** Director frames run since load; wait on a delta, not on wall time. */
export const simFrames = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __e2e?: { frames?: number } }).__e2e?.frames ?? 0);

/** Resolves once the director has run `n` more frames. */
export async function afterFrames(page: Page, n: number): Promise<void> {
  const f0 = await simFrames(page);
  await expect.poll(async () => (await simFrames(page)) - f0, { timeout: READY, intervals: [50] }).toBeGreaterThanOrEqual(n);
}
