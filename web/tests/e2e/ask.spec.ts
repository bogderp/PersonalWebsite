import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, holdClock, installClock, test } from "./fixtures";
import { stubStatus } from "./helpers/api";
import { controlStream, frame, push, stubStart } from "./helpers/chat";

const set = process.env.CONTENT_SET ?? "example";
const copyFile = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask-agent.yaml`, import.meta.url));
const copy = parse(readFileSync(copyFile, "utf8")) as { chat: { placeholder: string; send: string; contact_button: string; working: string } };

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

test("the contact button is inline text-sized and keeps the model's words and punctuation @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Else, you can [get in touch](#contact) with him." }) + frame("done", { message_id: "m", refusal: false }));
  const b = page.locator("[data-answer] button");
  await expect(b).toBeVisible();
  const { bh, ph } = await b.evaluate((el) => ({
    bh: el.getBoundingClientRect().height,
    ph: parseFloat(getComputedStyle(el.parentElement!).lineHeight),
  }));
  expect(bh).toBeLessThanOrEqual(ph * 1.2);
  await expect(page.locator("[data-answer] p")).toHaveText("Else, you can get in touch with him.");
});

test("sources sit under their own answer card and earlier answers keep theirs @both", async ({ page }) => {
  await page.goto("/ask?q=Hi");
  await push(page, frame("text", { delta: "Hello" }) + frame("source", { doc_id: "d1", title: "profile" }) + frame("done", { message_id: "m", refusal: false }));
  const first = page.locator(".turn").nth(0);
  await expect(first.locator(".a + [data-sources-slot] [data-sources] li")).toHaveText(["profile"]);
  const cardBottom = (await first.locator(".a").boundingBox())!;
  const chips = (await first.locator("[data-sources]").boundingBox())!;
  expect(chips.y).toBeGreaterThanOrEqual(cardBottom.y + cardBottom.height - 1);
  expect(chips.y - (cardBottom.y + cardBottom.height)).toBeLessThan(24);
  await expect(page.locator("[data-composer] [data-sources]")).toHaveCount(0);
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

const done = frame("done", { message_id: "m", refusal: false });
const send = async (page: import("./fixtures").Page, q: string) => {
  await page.getByLabel(copy.chat.placeholder).fill(q);
  await page.keyboard.press("Enter");
};
const bubbleTop = (page: import("./fixtures").Page, n: number) =>
  page.locator(".turn .q").nth(n).evaluate((el) => el.getBoundingClientRect().top);

test("a new question lands where the first one sat, earlier turns pushed up @both", async ({ page }) => {
  await page.goto("/ask");
  await send(page, "First?");
  await expect(page.locator(".turn .q")).toHaveCount(1);
  await expect(page.locator(".q[data-sending]")).toHaveCount(0);
  const first = await bubbleTop(page, 0);
  await push(page, frame("text", { delta: Array.from({ length: 12 }, (_, i) => `Paragraph ${i} of a long answer.`).join("\n\n") }) + done);
  await expect(page.locator("[data-answer]")).toContainText("Paragraph 11");
  await page.evaluate(() => (window as never as { __chat: { close(): void } }).__chat.close());
  await expect(page.getByLabel(copy.chat.placeholder)).toBeEnabled();
  await send(page, "Second?");
  await expect(page.locator(".turn .q")).toHaveCount(2);
  await expect(page.locator(".q[data-sending]")).toHaveCount(0);
  await expect.poll(async () => Math.abs((await bubbleTop(page, 1)) - first)).toBeLessThanOrEqual(24);
  const t = await page.locator("[data-thread]").evaluate((el) => el.scrollTop);
  expect(t).toBeGreaterThan(0);
});

test("the orb goes thinking, then a step dimmer while text streams, then idle @both", async ({ page }) => {
  await page.goto("/ask");
  const bg = page.locator("[data-chat-bg]");
  const opacity = () => bg.evaluate((el) => Number(getComputedStyle(el).opacity));
  await expect(bg).toHaveAttribute("data-state", "idle");
  await expect(page.locator("canvas[data-thinking]")).toBeAttached();
  await expect(page.locator(".turn canvas")).toHaveCount(0);
  await expect.poll(opacity).toBeLessThan(0.5);
  const fixed = await bg.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.position, s.pointerEvents, el.getBoundingClientRect().width === innerWidth];
  });
  expect(fixed).toEqual(["fixed", "none", true]);

  await send(page, "Hi");
  await expect(bg).toHaveAttribute("data-state", "thinking");
  await expect.poll(opacity).toBeGreaterThan(0.7);
  await push(page, frame("text", { delta: "Hello" }));
  await expect(bg).toHaveAttribute("data-state", "streaming");
  await expect.poll(opacity).toBeCloseTo(0.7, 1);
  await expect(page.locator("[data-working]")).toHaveText(copy.chat.working);
  await push(page, done);
  await page.evaluate(() => (window as never as { __chat: { close(): void } }).__chat.close());
  await expect(bg).toHaveAttribute("data-state", "idle");
  await expect(page.locator("[data-working]")).toHaveCount(0);
  await expect.poll(opacity).toBeLessThan(0.5);
});

test("reduced motion sends without a flight @both", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ask");
  await page.evaluate(() => {
    (window as never as { __anims: number }).__anims = 0;
    const real = Element.prototype.animate;
    Element.prototype.animate = function (...a: Parameters<typeof real>) {
      (window as never as { __anims: number }).__anims++;
      return real.apply(this, a);
    };
  });
  await send(page, "Hi");
  await expect(page.locator(".turn .q")).toHaveCount(1);
  expect(await page.evaluate(() => (window as never as { __anims: number }).__anims)).toBe(0);
});

test("the terms notice hides at send, before the conversation opens, and the composer stays put @both", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/chat/challenge", async (r) => {
    await gate;
    await r.fulfill({ json: { challenge_id: "ch-g", nonce: "n", bits: 1, expires_in: 120 } });
  });
  await page.goto("/ask");
  const input = page.getByLabel(copy.chat.placeholder);
  await expect(input).toBeEnabled();
  await expect(page.locator("[data-terms]")).toBeVisible();
  await input.fill("Hi");
  await input.press("Enter");
  await expect(page.locator("[data-terms]")).toBeHidden();
  const pinned = (await page.locator("[data-composer]").boundingBox())!.y;
  release();
  await push(page, frame("text", { delta: "Hello" }) + frame("done", { message_id: "m", refusal: false }));
  await expect(page.locator("[data-answer]")).toHaveText("Hello");
  expect((await page.locator("[data-composer]").boundingBox())!.y).toBe(pinned);
});

test("a failed start brings the terms notice back @both", async ({ page }) => {
  await page.route("**/api/chat/challenge", (r) => r.fulfill({ status: 503, json: { outcome: "agent_unavailable" } }));
  await page.goto("/ask");
  const input = page.getByLabel(copy.chat.placeholder);
  await expect(input).toBeEnabled();
  await input.fill("Hi");
  await input.press("Enter");
  await expect(page.locator("[data-notice] .line")).toBeVisible();
  await expect(page.locator("[data-terms]")).toBeVisible();
  await expect(input).toHaveValue("Hi");
});

test("off-topic, then a suggestion thinks, then reveals his written answer with no chat request @both", async ({ page }) => {
  await installClock(page);
  // Longest thinking time: with a short answer and the shortest one, the whole reveal ends before 2100 ms.
  await page.addInitScript(() => (Math.random = () => 0.999));
  const written = parse(readFileSync(fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/ask.yaml`, import.meta.url)), "utf8")) as { order?: number; question: string; answer: string }[];
  const first = [...written].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9))[0]!;
  const posts: string[] = [];
  page.on("request", (r) => r.method() === "POST" && /\/api\/chat(\/message)?$/.test(r.url()) && posts.push(r.url()));
  await page.goto("/ask?q=weather");
  await push(page, frame("sources", { doc_ids: [] }) + frame("done", { message_id: "m", refusal: true }));
  await page.evaluate(() => (window as never as { __chat: { close(): void } }).__chat.close());
  const btn = page.locator("[data-suggest] button").first();
  await expect(btn).toHaveText(first.question);
  const before = posts.length;
  const full = first.answer.replace(/\s+/g, " ").trim();
  await holdClock(page);
  await btn.click();
  const turn = page.locator(".turn").nth(1);
  const orb = page.locator("[data-chat-bg]");
  await expect(turn.locator("[data-question]")).toHaveText(first.question);
  await expect(orb).toHaveAttribute("data-state", "thinking");
  await expect(turn.locator("[data-answer]")).toHaveText("");
  await expect(page.getByLabel(copy.chat.placeholder)).toBeDisabled();
  await page.clock.runFor(1100); // under the shortest thinking time (1200 ms)
  await expect(orb).toHaveAttribute("data-state", "thinking");
  await expect(turn.locator("[data-answer]")).toHaveText("");
  await page.clock.runFor(1000); // past the longest (2000 ms) plus a few reveal ticks
  await expect(orb).toHaveAttribute("data-state", "streaming");
  await expect(turn.locator("[data-answer]")).not.toHaveText(full);
  await expect(page.getByLabel(copy.chat.placeholder)).toBeDisabled();
  // Rest of the reveal at WRITTEN's slowest tick (2 words per 35+25 ms). A long runFor replays every
  // frame, which a software-rendered orb can't finish inside the test timeout on CI.
  await page.clock.runFor(Math.ceil(full.split(" ").length / 2) * 60 + 200);
  await expect(turn.locator("[data-answer]")).toHaveText(full);
  await expect(orb).toHaveAttribute("data-state", "idle");
  await expect(turn.locator("[data-sources]")).toHaveCount(0);
  expect(posts.length).toBe(before);
  await expect(page.getByLabel(copy.chat.placeholder)).toBeEnabled();
});
