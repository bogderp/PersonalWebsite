const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { budgetRoutes, htmlRoutes, perfLevel } = require("./scripts/budget-lib.mjs");

const level = perfLevel(process.env.PERF_GATES);

// Listed from dist so each content set audits exactly the routes it builds; print/ is a PDF source.
// Unit tests require this config before any build, so dist may not exist yet.
const distDir = join(__dirname, "dist");
const urls = budgetRoutes(existsSync(distDir) ? htmlRoutes(distDir) : [])
  .filter((r) => !r.startsWith("/print/"))
  .map((r) => `http://localhost${r.endsWith("/") ? `${r}index.html` : r}`);

// The showpiece carries a heavier hero, so / has its own performance floor.
const home = ["^http://localhost(:\\d+)?/index\\.html$", 0.9];
const rest = ["^http://localhost(:\\d+)?/(?!index\\.html$).*", 0.95];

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
      assertMatrix: [home, rest].map(([matchingUrlPattern, minScore]) => ({
        matchingUrlPattern,
        assertions: {
          "categories:performance": [level, { minScore }],
          "categories:accessibility": ["error", { minScore: 0.95 }],
          "categories:best-practices": ["error", { minScore: 0.95 }],
          "cumulative-layout-shift": [level, { maxNumericValue: 0.02 }],
          "largest-contentful-paint": [level, { maxNumericValue: 1500 }],
        },
      })),
    },
  },
};
