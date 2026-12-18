import AxeBuilder from "@axe-core/playwright";
import { expect, READY, test } from "./fixtures";

const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/;
const FILL = { name: "Ada Example", email: "ada@example.com", message: "Hello, this is a long enough note." };

const PAGES = [
  { path: "/" },
  { path: "/about" },
];

async function fill(page: import("@playwright/test").Page) {
  await page.getByLabel("Name").fill(FILL.name);
  await page.getByLabel("Email").fill(FILL.email);
  await page.getByLabel("Message").fill(FILL.message);
}

for (const { path } of PAGES) {
  test.describe(`contact form on ${path} @both`, () => {

    test.describe("without JS", () => {
      test.use({ javaScriptEnabled: false });

      test("works without JS: posts the form natively", async ({ page }) => {
        let posted = "";
        await page.route("**/api/contact", (route) => {
          posted = route.request().postData() ?? "";
          return route.fulfill({ status: 303, headers: { location: `${path}#contact-sent` } });
        });
        await page.goto(path);
        const form = page.locator("form#contact");
        await expect(form).toHaveAttribute("method", "post");
        await expect(form).toHaveAttribute("action", "/api/contact");
        await expect(page.locator("#contact-sent")).toBeHidden();
        await fill(page);
        await page.getByRole("button", { name: "Send message" }).click();
        await expect(page).toHaveURL(/#contact-sent$/);
        await expect(page.locator("#contact-sent")).toBeVisible();
        const body = new URLSearchParams(posted);
        expect(body.get("return")).toBe(path);
        // The API treats an empty elapsed as absent (api test_empty_elapsed_is_treated_as_absent).
        expect(body.get("elapsed")).toBe("");
        expect(body.get("website")).toBe("");
      });

      test("shows the error note for #contact-error", async ({ page }) => {
        await page.goto(`${path}#contact-error`);
        await expect(page.locator("#contact-error")).toBeVisible();
        await expect(page.locator("#contact-error").getByRole("link", { name: "LinkedIn" })).toBeVisible();
      });
    });

    test("sends in place with JS", async ({ page }) => {
      let sent: Record<string, unknown> = {};
      await page.route("**/api/contact", (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { status: "sent" } });
      });
      await page.goto(path);
      const url = page.url();
      await fill(page);
      await page.getByRole("button", { name: "Send message" }).click();
      await expect(page.locator("form#contact [data-status]")).toHaveText("Thanks, your message is on its way.");
      expect(page.url()).toBe(url);
      expect(sent).toMatchObject({ ...FILL, return: path });
      expect(typeof sent.elapsed).toBe("number");
    });

    test("with the API dead it says so and points to LinkedIn, never an address", async ({ page }) => {
      // Nothing listens on 59999, so the browser sees a real network failure.
      await page.route("**/api/contact", (r) => r.continue({ url: "http://127.0.0.1:59999/api/contact" }));
      await page.goto(path);
      await fill(page);
      await page.getByRole("button", { name: "Send message" }).click();
      const offline = page.locator("form#contact [data-status]");
      await expect(offline).toBeVisible();
      await expect(offline).toContainText("I can't send messages right now.");
      await expect(offline.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", /linkedin\.com/);
      const html = await page.content();
      expect(html).not.toContain("mailto:");
      expect(html.replace(FILL.email, "")).not.toMatch(ADDRESS);
    });

    test("keeps focus on the send button while sending", async ({ page }) => {
      // The reply waits until the in-flight state is checked, so a slow page can't miss it.
      let reply!: () => void;
      const sent = new Promise<void>((r) => (reply = r));
      await page.route("**/api/contact", async (route) => {
        await sent;
        return route.fulfill({ json: { status: "sent" } });
      });
      await page.goto(path);
      await fill(page);
      const send = page.getByRole("button", { name: "Send message" });
      await send.focus();
      await page.keyboard.press("Enter");
      await expect(send).toHaveAttribute("aria-disabled", "true");
      await expect(send).toBeFocused();
      reply();
      await expect(page.locator("form#contact [data-status]")).toHaveText(/Thanks/);
      await expect(send).not.toHaveAttribute("aria-disabled", "true");
    });

    test("a send before the lazy enhancer loads still goes through it", async ({ page }) => {
      test.skip(path !== "/", "only / loads the enhancer lazily");
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      await page.route("**/_astro/enhance*.js", async (route) => {
        await held;
        return route.continue();
      });
      let posts = 0;
      await page.route("**/api/contact", (route) => {
        posts++;
        return route.fulfill({ json: { status: "sent" } });
      });
      await page.goto(path);
      await fill(page);
      const send = page.getByRole("button", { name: "Send message" });
      await send.focus();
      await page.keyboard.press("Enter");
      release();
      await expect(page.locator("form#contact [data-status]")).toHaveText(/Thanks/);
      expect(page.url()).not.toContain("/api/contact");
      expect(posts).toBe(1);
    });

    test("the message field asks for at least 10 characters", async ({ page }) => {
      await page.goto(path);
      await expect(page.getByLabel("Message")).toHaveAttribute("minlength", "10");
    });

    test("the honeypot is hidden from people and skipped by keyboard", async ({ page }) => {
      await page.goto(path);
      const trap = page.locator("input[name=website]");
      await expect(trap).toHaveAttribute("tabindex", "-1");
      await expect(trap).toHaveAttribute("autocomplete", "off");
      await expect(page.locator("label[for=contact-website]")).toHaveText("Leave this empty");
      const box = await trap.boundingBox();
      expect(box!.width).toBeLessThanOrEqual(1);
      await page.getByLabel("Message").focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Send message" })).toBeFocused();
    });

    test("is first-class on a phone: field types, 44px targets, no overflow", async ({ page }) => {
      await page.goto(path);
      // On phones the form waits behind a button once the city draws, which can land mid-test.
      if (path === "/") {
        await expect(page.locator("html")).toHaveAttribute("data-gl", /^(on|off)$/, { timeout: READY });
        const reveal = page.getByRole("button", { name: "Write me a message" });
        if (await reveal.isVisible()) await reveal.click();
      }
      await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
      await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "email");
      await expect(page.getByLabel("Name")).toHaveAttribute("autocomplete", "name");
      await expect(page.getByLabel("Message")).toHaveAttribute("maxlength", "5000");
      for (const el of [page.getByLabel("Name"), page.getByLabel("Email"), page.getByLabel("Message"), page.getByRole("button", { name: "Send message" })]) {
        expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("axe is clean on the form", async ({ page }) => {
      await page.goto(path);
      await page.locator("form#contact").scrollIntoViewIfNeeded();
      const results = await new AxeBuilder({ page }).include("#contact").analyze();
      expect(results.violations).toEqual([]);
    });
  });
}

test.describe("header link @both", () => {
  test("the header Contact link lands on the form", async ({ page }) => {
    await page.goto("/agents");
    const link = page.getByRole("banner").getByRole("link", { name: "Contact" });
    const anchor = (await link.getAttribute("href"))!.replace(/^\/#/, "");
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/#${anchor}$`));
    await expect(page.locator(`article.beat[id="${anchor}"]:has(form#contact)`)).toBeInViewport();
  });
});
