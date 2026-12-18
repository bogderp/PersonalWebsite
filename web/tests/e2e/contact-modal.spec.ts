import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test, type Page } from "./fixtures";
import { stubStatus } from "./helpers/api";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as {
  contact: { prefill_note: string; include_conversation: string; close: string };
};

type Opts = { source: "chat" | "form"; prefill?: string; transcript?: string };

async function open(page: Page, opts: Opts) {
  await page.goto("/agents");
  await page.locator("main").focus();
  await page.evaluate((detail) => document.dispatchEvent(new CustomEvent("contact-modal:open", { detail })), opts);
  await expect(page.getByRole("dialog")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await stubStatus(page);
  await page.route("**/api/chat/status", (route) => route.fulfill({ json: { state: "available" } }));
});

test("opens prefilled with the note and an unchecked include box, then sends source chat @both", async ({ page }) => {
  let sent: Record<string, unknown> = {};
  await page.route("**/api/contact", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { status: "sent" } });
  });
  await open(page, { source: "chat", prefill: "What do you build, exactly?", transcript: "Q: one\nA: two" });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(copy.contact.prefill_note)).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: copy.contact.include_conversation })).not.toBeChecked();
  await expect(dialog.getByLabel("Message")).toHaveValue("What do you build, exactly?");
  await dialog.getByLabel("Name").fill("Ada Example");
  await dialog.getByLabel("Email").fill("ada@example.com");
  await dialog.getByRole("button", { name: "Send message" }).click();
  await expect(dialog.locator("[data-status]")).toHaveText("Thanks, your message is on its way.");
  expect(sent).toMatchObject({ source: "chat", message: "What do you build, exactly?" });
  expect(typeof sent.elapsed).toBe("number");
});

test("sits centred in the viewport and is not stuck at the top-left @both", async ({ page }) => {
  await open(page, { source: "chat" });
  const box = (await page.getByRole("dialog").boundingBox())!;
  const vp = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThanOrEqual(2);
});

test("opens with no prefill and no transcript, include box hidden @both", async ({ page }) => {
  await open(page, { source: "chat" });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Message")).toHaveValue("");
  await expect(dialog.getByRole("checkbox", { name: copy.contact.include_conversation })).toBeHidden();
});

test("Escape closes it and focus returns @both", async ({ page }) => {
  await open(page, { source: "chat" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
});

test("a visible close button closes it and focus returns @both", async ({ page }) => {
  await open(page, { source: "chat" });
  const close = page.getByRole("dialog").getByRole("button", { name: copy.contact.close, exact: true });
  await expect(close).toBeVisible();
  const box = (await close.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
});

test("has no axe violations @both", async ({ page }) => {
  await open(page, { source: "chat", prefill: "What do you build, exactly?", transcript: "Q: one\nA: two" });
  await expect(page.getByRole("dialog").getByRole("button", { name: copy.contact.close })).toBeVisible();
  // Axe reads blended colours, so it must not sample the 0.2s fade-in.
  await expect(page.getByRole("dialog")).toHaveCSS("opacity", "1");
  const results = await new AxeBuilder({ page }).include("dialog").analyze();
  expect(results.violations).toEqual([]);
});

test("the page's own form is untouched by the modal template @both", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator("form#contact")).toHaveCount(1);
  await expect(page.locator("#cm-contact")).toHaveCount(0);
  await expect(page.getByLabel("Message")).toHaveCount(1);
});
