import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "./fixtures";
import { stubStatus } from "./helpers/api";
import { controlStream, frame, push, stubStart } from "./helpers/chat";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as { chat: { placeholder: string; send: string } };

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
