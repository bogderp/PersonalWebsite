import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4321);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  ...(process.env.CONTENT_SET === "real" ? { grep: /@real|@both/ } : { grepInvert: /@real/ }),
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [375, 768, 1440].map((width) => ({
    name: `w${width}`,
    use: { ...devices["Desktop Chrome"], viewport: { width, height: 900 } },
  })),
  webServer: {
    command: "npm run build && npm run preview",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
