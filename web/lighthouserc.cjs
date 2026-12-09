const { join } = require("node:path");
const { htmlRoutes } = require("./scripts/budget-lib.mjs");

// Listed from dist so each content set audits exactly the routes it builds; print/ is a PDF source.
const urls = htmlRoutes(join(__dirname, "dist"))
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
        "categories:performance": ["error", { minScore: 0.95 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.95 }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.02 }],
        "largest-contentful-paint": ["warn", { maxNumericValue: 1500 }],
      },
    },
  },
};
