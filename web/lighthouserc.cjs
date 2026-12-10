const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { htmlRoutes, perfLevel } = require("./scripts/budget-lib.mjs");

const level = perfLevel(process.env.PERF_GATES);

// Listed from dist so each content set audits exactly the routes it builds; print/ is a PDF source.
// Unit tests require this config before any build, so dist may not exist yet.
const distDir = join(__dirname, "dist");
const urls = (existsSync(distDir) ? htmlRoutes(distDir) : [])
  .filter((r) => !r.startsWith("/print/"))
  .map((r) => `http://localhost${r.endsWith("/") ? `${r}index.html` : r}`);

module.exports = {
  ci: {
    collect: {
      staticDistDir: "./dist",
      url: urls,
      numberOfRuns: 3,
      settings: {
        formFactor: "mobile",
        chromeFlags: "--no-sandbox --headless=new",
      },
    },
    assert: {
      assertions: {
        "categories:performance": [level, { minScore: 0.95 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.95 }],
        "cumulative-layout-shift": [level, { maxNumericValue: 0.02 }],
        "largest-contentful-paint": [level, { maxNumericValue: 1500 }],
      },
    },
  },
};
