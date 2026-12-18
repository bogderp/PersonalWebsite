import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "./fixtures";
import { stubStatus } from "./helpers/api";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as { chat: { placeholder: string }; terms: { start: string } };

test.beforeEach(async ({ page }) => {
  await stubStatus(page);
});

test("the home invite opens the chat in a dialog without leaving the page @both", async ({ page }) => {
  await page.goto("/?thinking=replay");
  const open = page.locator(".ask-invite a[data-ask-open]");
  await expect(open).toHaveAttribute("href", "/agents");
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const dialog = page.getByRole("dialog", { name: copy.chat.placeholder });
  await expect(dialog).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");

  const box = (await dialog.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - page.viewportSize()!.width / 2)).toBeLessThanOrEqual(2);

  await expect(dialog.getByLabel(copy.chat.placeholder)).toBeEnabled();
  await dialog.getByLabel(copy.chat.placeholder).fill("What has he built?");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog.locator("canvas[data-thinking], [data-answer]:not(:empty)").first()).toBeAttached();
  await expect(dialog.locator("[data-answer]:not(:empty)")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
