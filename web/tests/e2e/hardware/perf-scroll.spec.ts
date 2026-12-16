import { expect, test } from "../fixtures";
import { stubStatus } from "../helpers/api";
import { instrumentFrames, readFrames, resetFrames } from "../helpers/frames";

// Real frame cost while wheeling through the story, on real hardware; asserted only on a hardware renderer.
test("report frame cost @both @hardware", async ({ page }, info) => {
  await stubStatus(page);
  await instrumentFrames(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: 0 });
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  await page.waitForTimeout(5500);
  await resetFrames(page);
  for (let d = 0; d < size.height * 3; d += 120) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(800);
  const f = await readFrames(page);
  const renderer = await page.locator("canvas#particles").getAttribute("data-renderer");
  const line = `${info.project.name} ${renderer}: ${JSON.stringify(f)}`;
  console.log(line);
  await info.attach("frame-cost", { body: line, contentType: "text/plain" });
  expect(f.frames).toBeGreaterThan(20);
  test.skip(renderer !== "hardware", `software renderer: ${line}`);
  expect(f.loafMax).toBeLessThanOrEqual(200);
  expect(f.tickMsMedian).toBeLessThanOrEqual(4);
});
