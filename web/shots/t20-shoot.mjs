// Ad hoc: screenshots of the thinking state on the scripted replay, on the page clock so frames are the same on any machine.
// Run from web/ with the dev server up: BASE=http://127.0.0.1:4465 node shots/t20-shoot.mjs
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://127.0.0.1:4465";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [name, width, height, dpr] of [["w375", 375, 812, 2], ["w1440", 1440, 900, 1]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.clock.install({ time: 0 });
  await page.goto(`${BASE}/agents?thinking=replay`);
  await page.evaluate(() => document.querySelector("[data-chat-island]").scrollIntoView());
  const root = page.locator("[data-chat]");
  await root.locator("[data-start]").click();
  const input = root.locator('[name="message"]');
  await input.fill("What has Bogdan built with agents?");
  await input.press("Enter");
  const canvas = page.locator("canvas[data-thinking]");
  await canvas.waitFor();
  await page.waitForFunction(() => document.querySelector("canvas[data-thinking]")?.dataset.t !== undefined);
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 20));
  const until = async (fn, arg) => { while (!(await page.evaluate(fn, arg))) await page.clock.runFor(50); };
  const shot = async (tag) => {
    await canvas.scrollIntoViewIfNeeded().catch(() => {});
    const b = await page.locator(".turn").last().boundingBox();
    const y = Math.max(0, b.y - 12);
    await page.screenshot({ path: `shots/t20-${name}-${tag}.png`, clip: { x: width > 700 ? 140 : 0, y, width: width > 700 ? 760 : width, height: Math.min(height - y, b.height + 24) } });
  };
  await until(() => { const c = document.querySelector("canvas[data-thinking]"); return c && +c.dataset.notes >= 3 && +c.dataset.t - +c.dataset.last >= 560; });
  await shot("mid");
  console.log(name, await page.evaluate(() => ({ ...document.querySelector("canvas[data-thinking]").dataset })));
  await until(() => document.querySelector("[data-answer]")?.textContent.length > 120);
  await shot("speak");
  await until(() => !document.querySelector("canvas[data-thinking]"));
  await shot("settled");
  await ctx.close();
}
await browser.close();
