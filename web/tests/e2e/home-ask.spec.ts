import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "./fixtures";
import { stubStatus } from "./helpers/api";
import { controlStream, stubStart } from "./helpers/chat";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as { chat: { placeholder: string; send: string } };

test.beforeEach(async ({ page }) => {
  await stubStatus(page);
  await controlStream(page);
  await stubStart(page);
});

test("sending from the home input lands on /ask with the question and a thinking state @both", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("[data-ask-form]");
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel(copy.chat.placeholder).fill("What has he built?");
  await form.getByRole("button", { name: copy.chat.send, exact: true }).click();
  await page.waitForURL(/\/ask(\?|$)/);
  await expect(page.locator(".turn .q")).toHaveText("What has he built?");
  expect(new URL(page.url()).searchParams.has("q")).toBe(false);
  await expect(page.locator(".turn .thinking:not(:empty)")).toBeAttached();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an empty home input does nothing @both", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("[data-ask-form]");
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel(copy.chat.placeholder).fill("   ");
  await form.getByRole("button", { name: copy.chat.send, exact: true }).click();
  expect(new URL(page.url()).pathname).toBe("/");
});
