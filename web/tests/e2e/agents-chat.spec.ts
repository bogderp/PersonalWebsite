import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test, type Page } from "./fixtures";
import { chatStatusBody, stubStatus } from "./helpers/api";

const set = process.env.CONTENT_SET ?? "example";
const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${set}`;
const read = (f: string) => parse(readFileSync(fileURLToPath(new URL(`${dir}/${f}`, import.meta.url)), "utf8"));
const copy = read("ask-agent.yaml");
const asks = read("ask.yaml") as { question: string }[];

const frame = (name: string, data: object) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const json = (outcome: string, extra: object = {}) => ({ outcome, ...extra });

// The page gets a hand-fed response body, so a spec can assert the DOM between two chunks.
async function controlStream(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const enc = new TextEncoder();
    let ctrl: ReadableStreamDefaultController<Uint8Array>;
    Object.assign(window, {
      __chat: { ready: () => !!ctrl, push: (s: string) => ctrl.enqueue(enc.encode(s)), close: () => ctrl.close() },
    });
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/api/chat") || init?.method !== "POST") return real(input, init);
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
      return Promise.resolve(new Response(body, { headers: { "content-type": "text/event-stream" } }));
    };
  });
}
// The stream exists only after the first send has created the conversation.
const push = async (page: Page, s: string) => {
  await page.waitForFunction(() => (window as never as { __chat: { ready(): boolean } }).__chat.ready());
  await page.evaluate((x) => (window as never as { __chat: { push(s: string): void } }).__chat.push(x), s);
};

async function stubStart(page: Page) {
  let n = 0;
  await page.route("**/api/chat/challenge", (r) =>
    r.fulfill({ json: { challenge_id: `ch-${++n}`, nonce: "n", bits: 1, expires_in: 120 } }),
  );
  await page.route("**/api/chat/conversation", (r) => r.fulfill({ json: { conversation_id: "conv-1" } }));
}

async function openChat(page: Page) {
  await page.goto("/agents");
  const root = page.locator("[data-chat]");
  await page.locator("[data-chat-island]").scrollIntoViewIfNeeded();
  await expect(root).toBeVisible();
  return root;
}

async function start(page: Page) {
  const root = await openChat(page);
  await expect(root.getByRole("button", { name: copy.terms.start })).toHaveCount(0);
  await expect(root.getByLabel(copy.chat.placeholder)).toBeEnabled();
  return root;
}

test.beforeEach(async ({ page }) => {
  await stubStatus(page);
});

test("notice and input ready at once, then each delta renders before the next, with source chips @both", async ({ page }) => {
  await controlStream(page);
  await stubStart(page);
  const root = await start(page);
  await root.getByLabel(copy.chat.placeholder).fill("What do you build?");
  await root.getByRole("button", { name: copy.chat.send }).click();
  await push(page, frame("source", { doc_id: "a", title: "Note A" }));
  await expect(root.locator("[data-sources] li")).toHaveText(["Note A"]);
  await push(page, frame("text", { delta: "Hel" }));
  await expect(root.locator("[data-answer]")).toHaveText("Hel");
  await push(page, frame("text", { delta: "lo" }));
  await expect(root.locator("[data-answer]")).toHaveText("Hello");
  await push(page, frame("sources", { doc_ids: ["a"] }) + frame("done", { message_id: "m", refusal: false }));
  await expect(root.getByLabel(copy.chat.placeholder)).toBeEnabled();
  await expect(root.locator("[data-sources]")).toContainText(copy.chat.sources);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test("a limit outcome locks the input and the contact button opens the modal @both", async ({ page }) => {
  await stubStart(page);
  await page.route("**/api/chat", (r) =>
    r.request().method() === "POST"
      ? r.fulfill({ status: 429, json: json("conversation_limit") })
      : r.fallback(),
  );
  const root = await start(page);
  await root.getByLabel(copy.chat.placeholder).fill("One more?");
  await root.getByRole("button", { name: copy.chat.send }).click();
  await expect(root.getByText(copy.outcomes.conversation_limit.line)).toBeVisible();
  await expect(root.getByLabel(copy.chat.placeholder)).toBeDisabled();
  await root.getByRole("button", { name: copy.chat.contact_button }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the notice's contact link opens the modal @both", async ({ page }) => {
  const root = await openChat(page);
  await root.getByRole("button", { name: copy.terms.contact }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("axe finds no violations with the terms notice showing @both", async ({ page }) => {
  const root = await openChat(page);
  await expect(root.locator("[data-terms]")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test("with the API down the island shows the unavailable line and Retry @both", async ({ page }) => {
  await page.route("**/api/chat/status", (r) => r.abort());
  const root = await openChat(page);
  await expect(root.getByText(copy.status.unavailable)).toBeVisible();
  await expect(root.getByRole("button", { name: copy.chat.retry })).toBeVisible();
  await expect(root.getByLabel(copy.chat.placeholder)).toBeHidden();
  await expect(page.locator("#ask-section details")).toHaveCount(asks.length);
});

test("a site_limit status offers no input @both", async ({ page }) => {
  await page.route("**/api/chat/status", (r) => r.fulfill({ json: { ...chatStatusBody, state: "site_limit" } }));
  const root = await openChat(page);
  await expect(root.getByText(copy.status.site_limit)).toBeVisible();
  await expect(root.getByLabel(copy.chat.placeholder)).toBeHidden();
});

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the island stays hidden and any curated answers remain @both", async ({ page }) => {
    await page.goto("/agents");
    await expect(page.locator("[data-chat]")).toBeHidden();
    if (asks.length > 0) await expect(page.locator("#ask-section details").first()).toBeVisible();
  });
});

test("a first message sent right after the conversation is created, long after mount, is not flagged as a bot @both", async ({ page }) => {
  await page.route("**/api/chat/challenge", (r) =>
    r.fulfill({ json: { challenge_id: "ch-1", nonce: "n", bits: 1, expires_in: 120 } }),
  );
  await page.route("**/api/chat/conversation", (r) => r.fulfill({ json: { conversation_id: "conv-1" } }));
  // The page clock is skewed instead of waiting, so the spec never depends on machine speed.
  await page.addInitScript(() => {
    const real = performance.now.bind(performance);
    performance.now = () => real() + ((window as never as { __skew?: number }).__skew ?? 0);
  });
  let sent: { elapsed: number | null } | undefined;
  await page.route("**/api/chat", (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    sent = r.request().postDataJSON();
    return r.fulfill({
      headers: { "content-type": "text/event-stream" },
      body: frame("text", { delta: "Hi" }) + frame("done", { message_id: "m", refusal: false }),
    });
  });
  const root = await openChat(page);
  await page.evaluate(() => Object.assign(window, { __skew: 2000 }));
  await root.getByLabel(copy.chat.placeholder).fill("Quick one");
  await root.getByRole("button", { name: copy.chat.send }).click();
  await expect(root.locator("[data-answer]")).toHaveText("Hi");
  expect(sent!.elapsed).toBeGreaterThanOrEqual(1500);
});
