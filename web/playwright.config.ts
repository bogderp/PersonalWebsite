import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4321);
// Real content is the default so a plain local run matches CI; CONTENT_SET=example opts into the fixtures.
process.env.CONTENT_SET ??= "real";
const real = process.env.CONTENT_SET === "real";
const ci = !!process.env.CI;

// Headless Chromium falls back to SwiftShader (CPU), as on CI. E2E_RENDERER=sw forces it; else Metal on a Mac, D3D11 on Windows.
const angle: Record<string, string[]> = {
  sw: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  darwin: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  win32: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
};
const args = process.env.E2E_RENDERER === "sw" ? angle.sw : angle[process.platform];
const gpu = args ? { launchOptions: { args } } : {};

// Tests need @real or @both (untagged never runs). @quarantine marks a known flake: out of gating
// runs, run alone with `npm run e2e:quarantine`.
const quarantine = process.env.E2E_QUARANTINE === "1";
const grep = quarantine ? /@quarantine/ : real ? /@real|@both/ : /@both/;
// tests/e2e/hardware: smoothness, perf and long real-time walks for a real GPU. Never gating; E2E_HARDWARE=1 runs only them.
const hardware = process.env.E2E_HARDWARE === "1";

export default defineConfig({
  testDir: hardware ? "tests/e2e/hardware" : "tests/e2e",
  ...(hardware ? {} : { testIgnore: "**/hardware/**" }),
  // The one deadline, a hang detector (specs may name none: tests/unit/e2e-guard.test.ts). Specs advance time on the
  // page clock and every expect waits on an outcome with no deadline of its own: at 6x CPU throttle a director frame
  // took over 5 s while builds ran, so any per-assertion number would be a guess at the machine's speed.
  timeout: 180_000,
  expect: { timeout: 0 },
  fullyParallel: true,
  forbidOnly: ci,
  // One retry on CI only; the list reporter's summary prints the flaky count and names.
  retries: ci ? 1 : 0,
  reporter: "list",
  grep,
  ...(quarantine ? {} : { grepInvert: /@quarantine/ }),
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [375, 768, 1440].map((width) => ({
    name: `w${width}`,
    use: { ...devices["Desktop Chrome"], ...gpu, viewport: { width, height: 900 } },
  })),
  webServer: {
    // process.pid is the runner; the wrapper stops the preview when it dies.
    command: `npm run build && node scripts/e2e-server.mjs --watch-pid ${process.pid} -- node node_modules/astro/bin/astro.mjs preview --ignore-lock --host 127.0.0.1 --port ${port}`,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1", DEV_PAGES: "1" } as Record<string, string>,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
});
