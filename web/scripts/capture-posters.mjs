// Regenerates public/posters by hand whenever a formation changes; CI never runs this.
// Builds with the dev page, serves dist, and captures each distinct posterKey in both themes.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { parse } from "yaml";
import { flattenStory, posterKey } from "../src/lib/story.ts";

const web = fileURLToPath(new URL("../", import.meta.url));
const out = `${web}public/posters`;
const port = Number(process.env.E2E_PORT ?? 4620);
const SETS = ["../content/example", "../content/real", "tests/fixtures/content/example", "tests/fixtures/content/real"];
// Dense formations overshoot the 120 KB poster budget at webp q75; step quality down for those only.
const MAX_BYTES = 120 * 1024;
const THEMES = ["dark", "light"];
const bin = (name) => `${web}node_modules/.bin/${name}`;

const only = process.argv.slice(2); // optional posterKeys to regenerate
const beats = new Map();
for (const set of SETS)
  for (const { beat } of flattenStory(parse(readFileSync(`${web}${set}/story.yaml`, "utf8"))))
    beats.set(posterKey(beat), beat);

rmSync(`${web}dist`, { recursive: true, force: true });
execFileSync(bin("astro"), ["build"], {
  cwd: web,
  stdio: "inherit",
  env: { ...process.env, DEV_PAGES: "1", ASTRO_TELEMETRY_DISABLED: "1" },
});
const server = spawn(bin("astro"), ["preview", "--ignore-lock", "--host", "127.0.0.1", "--port", String(port)], {
  cwd: web,
  stdio: "ignore",
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
});
const stop = () => server.kill("SIGTERM");
process.on("exit", stop);

try {
  mkdirSync(out, { recursive: true });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", (e) => console.error(e.message));
  for (const [key, beat] of beats) {
    if (only.length && !only.includes(key)) continue;
    for (const theme of THEMES) {
      const q = new URLSearchParams({ f: beat.formation, theme, still: "1", clock: "fixed", size: "320", full: "1" });
      if (beat.camera) q.set("camera", beat.camera);
      if (beat.focus) q.set("focus", String(beat.focus));
      await page.goto(`${base}/dev/particles?${q}`);
      const canvas = page.locator("#particles");
      await canvas.waitFor();
      await page.waitForFunction(() => document.querySelector("#particles")?.dataset.settled === "1", null, { timeout: 180_000 });
      const png = await canvas.screenshot({ type: "png" });
      await sharp(png).avif({ quality: 50 }).toFile(`${out}/${key}-${theme}.avif`);
      await sharp(png).webp({ quality: 75 }).toFile(`${out}/${key}-${theme}.webp`);
      for (let qual = 65; qual >= 35 && statSync(`${out}/${key}-${theme}.webp`).size > MAX_BYTES; qual -= 10)
        await sharp(png).webp({ quality: qual }).toFile(`${out}/${key}-${theme}.webp`);
      console.log(`${key}-${theme}`);
    }
  }
  await browser.close();
} finally {
  stop();
}
