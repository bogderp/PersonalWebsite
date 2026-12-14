import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4321);
// Headless Chromium falls back to SwiftShader (CPU); on a Mac, Metal ANGLE draws on the real GPU. CI (Linux) keeps SwiftShader.
const gpu = process.platform === "darwin" ? { launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } } : {};

export default defineConfig({
  testDir: "tests/e2e",
  // Still-mode tests wait on 480 sim frames under 60 s expects; CI draws ~10x slower than a laptop.
  timeout: 90_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  ...(process.env.CONTENT_SET === "real" ? { grep: /@real|@both/ } : { grepInvert: /@real/ }),
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [375, 768, 1440].map((width) => ({
    name: `w${width}`,
    use: { ...devices["Desktop Chrome"], ...gpu, viewport: { width, height: 900 } },
  })),
  webServer: {
    // $PPID is the Playwright runner under sh -c; the wrapper stops the preview when it dies.
    command: `npm run build && node scripts/e2e-server.mjs --watch-pid $PPID -- node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port ${port}`,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1", DEV_PAGES: "1" } as Record<string, string>,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
