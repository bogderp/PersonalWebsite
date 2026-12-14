// Local stand-in for .github/workflows/ci.yml: real content, SwiftShader, clean dist, the same
// cells (3 widths x 2 shards, 2 workers) plus the story fixture run. Keep in step with ci.yml.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const port = process.env.E2E_PORT ?? "4491";
const fixturePort = process.env.E2E_FIXTURE_PORT ?? "4492";
// A dead proxy target, like CI: a local API on :8000 would hide failures there.
const base = { ...process.env, CI: "1", CONTENT_SET: "real", E2E_RENDERER: "sw", API_PROXY_TARGET: "http://127.0.0.1:59999" };
const win = process.platform === "win32";
const results = [];

function run(name, cmd, args, env = {}) {
  console.log(`\n=== ${name}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...base, ...env }, shell: win });
  results.push([name, r.status === 0]);
}

rmSync("dist", { recursive: true, force: true });
run("check", "npm", ["run", "check"]);
run("unit", "npm", ["test"]);
for (const width of [375, 768, 1440]) {
  for (const shard of [1, 2]) {
    run(`e2e w${width} ${shard}/2`, "npx", ["playwright", "test", `--project=w${width}`, `--shard=${shard}/2`, "--workers=2"], { E2E_PORT: port });
  }
  run(`story fixture w${width}`, "npx", ["playwright", "test", "tests/e2e/story.spec.ts", `--project=w${width}`, "--workers=2"], {
    CONTENT_DIR: "tests/fixtures/content",
    E2E_PORT: fixturePort,
  });
}

console.log("\n=== gate:ci summary");
for (const [name, ok] of results) console.log(`${ok ? "pass" : "FAIL"}  ${name}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
