import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "./fixtures";
import { stubStatus } from "./helpers/api";
import { controlStream, frame, push, stubStart } from "./helpers/chat";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as { chat: { placeholder: string; send: string; contact_button: string } };

test.beforeEach(async ({ page }) => {
  await stubStatus(page);
  await controlStream(page);
  await stubStart(page);
});

test("/ask with no question is an empty chat ready for input @both", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.getByLabel(copy.chat.placeholder)).toBeEnabled();
  await expect(page.locator(".turn")).toHaveCount(0);
});

test("/ask?q sends once, strips q, and a reload does not resend @both", async ({ page }) => {
  await page.goto("/ask?q=What%20do%20you%20build%3F");
  await expect(page.locator(".turn .q")).toHaveText("What do you build?");
  await expect(page.locator(".turn .thinking:not(:empty)")).toBeAttached();
  expect(new URL(page.url()).searchParams.has("q")).toBe(false);
  await push(page, frame("text", { delta: "Hello" }) + frame("done", { message_id: "m", refusal: false }));
  await expect(page.locator("[data-answer]")).toHaveText("Hello");
  await expect(page.getByLabel(copy.chat.placeholder)).toBeEnabled();

  await page.reload();
  await expect(page.getByLabel(copy.chat.placeholder)).toBeEnabled();
  await expect(page.locator(".turn")).toHaveCount(0);
});

test("the answer uses the page width, not a boxed panel @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Hello" }) + frame("done", { message_id: "m", refusal: false }));
  await expect(page.locator("[data-answer]")).toHaveText("Hello");
  const w = page.viewportSize()!.width;
  const box = (await page.locator("[data-thread]").boundingBox())!;
  expect(box.width).toBeGreaterThan(Math.min(w - 80, 640));
});

test("a #contact link in an answer is a button that opens the contact modal @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Write to him: [Get in touch](#contact)" }) + frame("done", { message_id: "m", refusal: false }));
  await page.locator("[data-answer] button").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the agent orb idles on /ask before any question @both", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.locator("canvas[data-thinking]")).toBeVisible();
  await expect(page.locator(".turn")).toHaveCount(0);
});

test("a one-line question bubble hugs its text @both", async ({ page }) => {
  // A tall page gives the thread spare height, which a stretched grid would hand to the bubble.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 });
  await page.goto("/ask?q=Hi");
  const q = page.locator(".turn .q");
  await expect(q).toHaveText("Hi");
  await push(page, frame("text", { delta: "Hello" }) + frame("done", { message_id: "m", refusal: false }));
  await expect(page.locator("[data-answer]")).toHaveText("Hello");
  const { h, lh } = await q.evaluate((el) => {
    const s = getComputedStyle(el);
    return { h: el.getBoundingClientRect().height, lh: parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5 };
  });
  expect(h).toBeLessThanOrEqual(lh * 2);
});

test("the contact button is inline text-sized and takes no trailing punctuation @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Else, you can [Get in touch](#contact)." }) + frame("done", { message_id: "m", refusal: false }));
  const b = page.locator("[data-answer] button");
  await expect(b).toBeVisible();
  const { bh, ph } = await b.evaluate((el) => ({
    bh: el.getBoundingClientRect().height,
    ph: parseFloat(getComputedStyle(el.parentElement!).lineHeight),
  }));
  expect(bh).toBeLessThanOrEqual(ph * 1.2);
  await expect(page.locator("[data-answer] p")).toHaveText(`Else, you can ${copy.chat.contact_button}`);
});

test("sources sit with the composer and the answer is a card @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Hello" }) + frame("source", { doc_id: "d1", title: "profile" }) + frame("done", { message_id: "m", refusal: false }));
  await expect(page.locator("[data-composer] [data-sources]")).toBeVisible();
  await page.evaluate(() => (window as never as { __chat: { close(): void } }).__chat.close());
  const bg = () => page.locator(".turn .a").evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect.poll(bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("the heading goes compact once a question is sent @both", async ({ page }) => {
  await page.goto("/ask");
  const size = () => page.locator(".ask-page h1").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await page.getByLabel(copy.chat.placeholder).fill("Hi");
  await page.keyboard.press("Enter");
  await expect.poll(size).toBeLessThan(before / 1.5);
});
