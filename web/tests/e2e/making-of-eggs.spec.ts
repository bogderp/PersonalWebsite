import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const dir = `../../${process.env.CONTENT_DIR ?? "../content"}/${process.env.CONTENT_SET ?? "example"}`;
const logFile = fileURLToPath(new URL(`${dir}/build-log.yaml`, import.meta.url));
const doc = (existsSync(logFile) ? parse(readFileSync(logFile, "utf8")) : {}) as {
  eggs?: { id: string; feat?: string; body: string }[];
  records?: { egg?: string }[];
};
// Only eggs a chapter carries are on the page.
const placed = new Set((doc.records ?? []).map((r) => r.egg));
const eggs = (doc.eggs ?? []).filter((e) => placed.has(e.id));

const eggTest = eggs.length < 2 ? test.skip : test;

const [a, b] = eggs as [(typeof eggs)[number], (typeof eggs)[number]];
const phrase = (s: string) => s.trim().split(/\s+/).slice(0, 6).join(" ");
// A distinctive phrase from the how-to, which must never reach the page until the egg opens.
const secret = (e: (typeof eggs)[number]) => phrase(e.body);
// The same for the write-up of what was built, which opens with the how-to, feat first.
const secrets = (e: (typeof eggs)[number]) => [phrase(e.body), ...(e.feat ? [phrase(e.feat)] : [])];
const entry = (page: import("@playwright/test").Page, id: string) => page.locator(`[data-egg="${id}"]`);
const blur = (page: import("@playwright/test").Page, id: string) =>
  entry(page, id).locator("[data-egg-body]").evaluate((el) => getComputedStyle(el).filter);

const WARNING = "Spoiler: this exposes an easter egg and how to find it.";
// Words that name a censored egg or its trigger; none may be readable on the page before a confirm.
const TRIGGERS = /konami|helicopter|\bheli\b|multiplayer|gamepad|game controller|gyro|\btilt|up,? up,? down|\bpilot(?!s?\b)|\bflyable|\bcheat/i;

test.beforeEach(async ({ context }) => context.clearCookies());

eggTest("locked passages show only the neutral warning; neither the feat nor the how-to is in the page or its scripts @both", async ({ page, request }) => {
  const html = await (await request.get("/making-of")).text();
  for (const e of eggs) for (const s of secrets(e)) expect(html).not.toContain(s);
  await page.goto("/making-of");
  await page.waitForLoadState("networkidle");
  for (const src of await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.endsWith(".js")))) {
    const js = await (await request.get(src)).text();
    for (const e of eggs) for (const s of secrets(e)) expect(js, src).not.toContain(s);
  }
  for (const e of eggs) {
    const li = entry(page, e.id);
    await expect(li.getByText(WARNING)).toBeVisible();
    expect(await li.innerText()).not.toMatch(TRIGGERS);
    expect(await li.evaluate((el) => el.outerHTML)).not.toMatch(TRIGGERS);
    const body = li.locator("[data-egg-body]");
    await expect(body).toHaveAttribute("aria-hidden", "true");
    await expect(body).toHaveAttribute("inert", "");
    expect(await body.evaluate((el) => getComputedStyle(el).userSelect)).toBe("none");
    for (const s of secrets(e)) expect(await li.innerText()).not.toContain(s);
  }
});

eggTest("a locked body is drawn as dots in the shape of its filler lines, with the blur only as fallback @both", async ({ page, browser }) => {
  await page.goto("/making-of");
  const li = entry(page, a.id);
  await expect(li.locator("canvas[data-egg-dots]")).toHaveCount(1);
  await expect(li.locator("[data-egg-body]")).toHaveAttribute("data-dots", "");
  await expect.poll(() => blur(page, a.id)).toBe("none");
  expect(await li.locator("[data-egg-body]").evaluate((el) => getComputedStyle(el).color)).toBe("rgba(0, 0, 0, 0)");
  // Lit pixels sit on the filler's text rows, so the canvas is not blank.
  expect(await li.locator("canvas[data-egg-dots]").evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0))).toBe(true);

  const off = await browser.newContext({ javaScriptEnabled: false });
  const p = await off.newPage();
  await p.goto("/making-of");
  await expect(p.locator("canvas[data-egg-dots]")).toHaveCount(0);
  expect(await blur(p, a.id)).toContain("blur");
  await off.close();
});

eggTest("confirming reveals only that egg for this page view and stores nothing @both", async ({ page }) => {
  await page.goto("/making-of");
  const dialog = page.getByRole("dialog");
  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("This spoils a secret");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "locked");

  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await dialog.getByRole("button", { name: "Keep hidden" }).click();
  await expect(entry(page, a.id).locator("canvas[data-egg-dots]")).toHaveCount(1);

  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  await dialog.getByRole("button", { name: "Show", exact: true }).click();
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "open");
  await expect(entry(page, a.id).locator("[data-egg-body]")).toContainText(secret(a));
  if (a.feat) {
    const text = await entry(page, a.id).locator("[data-egg-body]").innerText();
    expect(text.indexOf(phrase(a.feat))).toBeGreaterThanOrEqual(0);
    expect(text.indexOf(phrase(a.feat))).toBeLessThan(text.indexOf(secret(a)));
  }
  await expect(entry(page, a.id).locator("canvas[data-egg-dots]")).toHaveCount(0);
  await expect.poll(() => blur(page, a.id)).toBe("none");
  await expect(entry(page, b.id)).toHaveAttribute("data-state", "locked");
  expect(await entry(page, b.id).locator("[data-egg-body]").innerText()).not.toContain(secret(b));
  expect(await page.evaluate(() => [localStorage.getItem("eggs-revealed"), localStorage.getItem("eggs-found")])).toEqual([null, null]);

  await page.reload();
  await expect(entry(page, a.id)).toHaveAttribute("data-state", "locked");
});

eggTest("found or revealed state under new and old ids never opens a spoiler on load @both", async ({ page }) => {
  await page.addInitScript(() => {
    const ids = ["e-1", "e-2", "e-3", "pilot", "sky", "konami"];
    localStorage.setItem("eggs-found", JSON.stringify(ids));
    localStorage.setItem("eggs-revealed", JSON.stringify(ids));
  });
  await page.goto("/making-of");
  await page.waitForLoadState("networkidle");
  for (const e of eggs) {
    await expect(entry(page, e.id)).toHaveAttribute("data-state", "locked");
    await expect(entry(page, e.id).getByRole("button", { name: /reveal/i })).toBeVisible();
    for (const s of secrets(e)) expect(await entry(page, e.id).innerText()).not.toContain(s);
    for (const s of secrets(e)) expect(await entry(page, e.id).evaluate((el) => el.textContent)).not.toContain(s);
  }
});

eggTest("Hide again re-locks an opened passage and it stays hidden after reload @both", async ({ page }) => {
  await page.goto("/making-of");
  const li = entry(page, a.id);
  await expect(li.getByRole("button", { name: /hide again/i })).toBeHidden();
  await li.getByRole("button", { name: /reveal/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Show", exact: true }).click();
  await expect(li).toHaveAttribute("data-state", "open");
  await li.getByRole("button", { name: /hide again/i }).click();
  await expect(li).toHaveAttribute("data-state", "locked");
  await expect(li.getByRole("button", { name: /hide again/i })).toBeHidden();
  await expect(li.getByRole("button", { name: /reveal/i })).toBeVisible();
  for (const s of secrets(a)) expect(await li.evaluate((el) => el.textContent)).not.toContain(s);
  await expect(li.locator("[data-egg-body]")).toHaveAttribute("inert", "");
  await page.reload();
  await expect(li).toHaveAttribute("data-state", "locked");
});

eggTest("reduced motion keeps the plain blur, without dots or its transition @both", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/making-of");
  await expect(page.locator("canvas[data-egg-dots]")).toHaveCount(0);
  expect(await blur(page, a.id)).toContain("blur");
  const t = await entry(page, a.id).locator("[data-egg-body]").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(t).toBe("0s");
});

eggTest("axe is clean with the dialog open @both", async ({ page }) => {
  await page.goto("/making-of");
  await entry(page, a.id).getByRole("button", { name: /reveal/i }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

eggTest("the page names no trigger: ids, labels, alt text, titles and meta carry no hint @both", async ({ page, request }) => {
  const html = await (await request.get("/making-of")).text();
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
  expect(visible.match(TRIGGERS)?.[0]).toBeUndefined();
  for (const e of eggs) expect(e.id).not.toMatch(/pilot|sky|konami|heli|game|cheat|arcade/i);
  await page.goto("/making-of");
  const attrs = await page.evaluate(() =>
    [...document.querySelectorAll("[data-egg], [data-egg] *")].flatMap((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`)),
  );
  expect(attrs.join("\n")).not.toMatch(TRIGGERS);
  const chapters = await page.locator("[data-record]").evaluateAll((els) => els.map((el) => `${(el as HTMLElement).dataset.record} ${el.querySelector("h3")?.textContent}`));
  expect(chapters.join("\n")).not.toMatch(TRIGGERS);
});

eggTest("the locked sky diagram draws no craft: its static fallback is only the skyline and a light @both", async ({ page }) => {
  await page.goto("/making-of");
  const paths = await page.locator('[data-mk-art="sky"] path').count();
  expect(paths).toBe(2);
});

// Inline `!!sp … sp!!` spans, in page order: the intro, then each record's title and body.
type Doc = { intro?: string; records?: { title: string; body: string }[] };
const logDoc = doc as Doc;
const MARKED = /!!sp([\s\S]*?)sp!!/g;
const words = [logDoc.intro ?? "", ...(logDoc.records ?? []).flatMap((r) => [r.title, r.body])].flatMap((t) =>
  [...t.matchAll(MARKED)].map((m) => m[1]!.trim().replace(/\s+/g, " ")),
);
const spanTest = words.length === 0 ? test.skip : test;
const lock = (page: import("@playwright/test").Page, n: number) => page.locator("[data-isp]").nth(n).locator("[data-isp-lock]");
const norm = (s: string) => s.replace(/\s+/g, " ");

spanTest("inline spans: marked words are in no HTML, script or visible text before a confirm @both", async ({ page, request }) => {
  const html = await (await request.get("/making-of")).text();
  expect(html).not.toMatch(/!!sp|sp!!/);
  for (const w of words) expect(norm(html)).not.toContain(w);
  await page.goto("/making-of");
  await page.waitForLoadState("networkidle");
  for (const src of await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.endsWith(".js")))) {
    const js = norm(await (await request.get(src)).text());
    for (const w of words) expect(js, src).not.toContain(w);
  }
  await expect(page.locator("[data-isp]")).toHaveCount(words.length);
  for (let i = 0; i < words.length; i++) {
    const span = page.locator("[data-isp]").nth(i);
    await expect(span).toHaveAttribute("data-state", "locked");
    await expect(lock(page, i)).toHaveAttribute("role", "button");
    await expect(lock(page, i)).toHaveAttribute("aria-label", "Spoiler, activate to reveal");
    expect(await span.evaluate((el) => el.textContent)).toBe("");
    expect(await lock(page, i).evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("radial-gradient");
  }
  expect(norm(await page.locator("main").innerText())).not.toMatch(new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")));
});

spanTest("inline spans: a confirm opens only that span, for this view, and stores nothing @both", async ({ page }) => {
  await page.goto("/making-of");
  await lock(page, 0).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Spoiler: this exposes an easter egg and how to find it");
  await dialog.getByRole("button", { name: "Show", exact: true }).click();
  const first = page.locator("[data-isp]").first();
  await expect(first).toHaveAttribute("data-state", "open");
  await expect(first.locator(".isp-text")).toHaveText(words[0]!.replace(/\*+/g, ""));
  for (let i = 1; i < words.length; i++) {
    await expect(page.locator("[data-isp]").nth(i)).toHaveAttribute("data-state", "locked");
    expect(norm(await page.locator("[data-isp]").nth(i).innerText())).not.toContain(words[i]!);
  }
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await first.getByRole("button", { name: "Hide spoiler again" }).click();
  await expect(first).toHaveAttribute("data-state", "locked");
  expect(norm(await first.evaluate((el) => el.textContent ?? ""))).not.toContain(words[0]!);
  await page.reload();
  await expect(page.locator("[data-isp][data-state=open]")).toHaveCount(0);
});

spanTest("inline spans: cancel and Escape keep a span locked @both", async ({ page }) => {
  await page.goto("/making-of");
  const dialog = page.getByRole("dialog");
  await lock(page, 0).click();
  await dialog.getByRole("button", { name: "Keep hidden" }).click();
  await expect(page.locator("[data-isp]").first()).toHaveAttribute("data-state", "locked");
  await lock(page, 0).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("[data-isp]").first()).toHaveAttribute("data-state", "locked");
  expect(norm(await page.locator("[data-isp]").first().evaluate((el) => el.textContent ?? ""))).not.toContain(words[0]!);
});

spanTest("inline spans: the keyboard focuses, opens and hides a span, with a visible focus style @both", async ({ page }) => {
  await page.goto("/making-of");
  await lock(page, 0).focus();
  await expect(lock(page, 0)).toBeFocused();
  expect(await lock(page, 0).evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Enter");
  const first = page.locator("[data-isp]").first();
  await expect(first).toHaveAttribute("data-state", "open");
  await page.locator("[data-isp]").first().locator(".isp-hide").focus();
  await page.keyboard.press("Space");
  await expect(first).toHaveAttribute("data-state", "locked");
  await expect(lock(page, 0)).toBeFocused();
});

spanTest("inline spans: reduced motion gives a plain blur and no visible text @both", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/making-of");
  expect(await lock(page, 0).evaluate((el) => getComputedStyle(el).filter)).toContain("blur");
  expect(await lock(page, 0).evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
});
