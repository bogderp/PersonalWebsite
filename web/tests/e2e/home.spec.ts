import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";

const real = (process.env.CONTENT_SET ?? "example") === "real";

const contentDir = process.env.CONTENT_DIR ?? "../content";
const set = process.env.CONTENT_SET ?? "example";
const read = (f: string) => readFileSync(join(contentDir, set, f), "utf8");
const site = parse(read("site.yaml")) as {
  name: string;
  tagline: string;
  pillars: { title: string; body: string }[];
};
const experience = parse(read("experience.yaml")) as { company: string; kind?: string }[];
const ask = parse(read("ask.yaml")) as { question: string; answer: string }[] | null;
const featured = readdirSync(join(contentDir, set, "work"))
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const fm = parse(read(`work/${f}`).split("---")[1] ?? "") as { title: string; featured: boolean; order: number };
    return fm;
  })
  .filter((w) => w.featured)
  .sort((a, b) => a.order - b.order);

test("home shows the name and tagline", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(site.name);
  await expect(page.getByText(site.tagline)).toBeVisible();
});

test("no request leaves the origin", async ({ page, baseURL }) => {
  const baseOrigin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== baseOrigin) foreign.push(r.url());
  });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(foreign).toEqual([]);
});

test("no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("home has no render-blocking script", async ({ page }) => {
  await page.goto("/");
  const blocking = await page.locator("script").evaluateAll((els) =>
    els.filter((el) => {
      const s = el as HTMLScriptElement;
      return !s.noModule && s.type !== "module" && !s.async && !s.defer;
    }).length,
  );
  expect(blocking).toBe(0);
});

test.describe("still name", () => {
test.use({ reducedMotion: "reduce" });
test("the name is a two-line expanded plate", async ({ page }, info) => {
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText(site.name);
  await expect(h1.locator("span")).toHaveCount(2);
  const s = await h1.evaluate((e) => [getComputedStyle(e).fontStretch, getComputedStyle(e).fontSize]);
  expect(s[0]).toBe("125%");
  expect(s[1]).toBe({ w375: "52px", w768: "84px", w1440: "132px" }[info.project.name]);
});

});

test("hero offers work, agents and the resume", async ({ page }) => {
  await page.goto("/");
  const see = page.getByRole("link", { name: "See my work" });
  if (real) await expect(see).toHaveCount(0);
  else await expect(see).toHaveAttribute("href", "#work");
  await expect(page.getByRole("link", { name: "How I build with agents" }).first()).toHaveAttribute(
    "href",
    "/agents",
  );
  await expect(page.getByRole("link", { name: "Download resume" })).toHaveAttribute(
    "href",
    "/resume.pdf",
  );
});

test("scenes appear in story order", async ({ page }) => {
  await page.goto("/");
  expect(
    await page.locator("figure[data-scene]").evaluateAll((els) => els.map((e) => e.getAttribute("data-scene"))),
  ).toEqual(["signal", "state", "career", "agents"]);
});

test("pillars, featured work and experience come from content", async ({ page }) => {
  await page.goto("/");
  for (const p of site.pillars) {
    await expect(page.getByRole("heading", { level: 3, name: p.title })).toBeVisible();
  }
  const titles = await page.locator("#work-section h3").allTextContents();
  expect(titles.map((t) => t.trim())).toEqual(featured.map((w) => w.title));
  await expect(page.locator("#work-section")).toHaveCount(featured.length ? 1 : 0);
  const companies = [...new Set(experience.filter((r) => r.kind !== "student").map((r) => r.company))];
  for (const c of companies) {
    const link = page.locator("#experience-section a", { hasText: c }).first();
    await expect(link).toHaveAttribute("href", /^\/about#[a-z0-9-]+$/);
  }
});

test("ask section appears only with questions", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#ask-section")).toHaveCount(ask?.length ? 1 : 0);
  await expect(page.locator("#ask-section details")).toHaveCount(ask?.length ?? 0);
});

test("ask questions follow ask.yaml order", async ({ page }) => {
  test.skip(!ask?.length, "no questions in this set");
  await page.goto("/");
  const texts = (await page.locator("#ask-section summary").allTextContents()).map((t) => t.trim());
  expect(texts).toEqual(ask!.map((q) => q.question));
});

test("suggested questions open without JavaScript", async ({ browser }) => {
  test.skip(!ask?.length, "no questions in this set");
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${process.env.E2E_BASE ?? `http://127.0.0.1:${process.env.E2E_PORT ?? 4321}`}/`);
  const first = page.locator("#ask-section details").first();
  await first.locator("summary").click();
  const answer = (await first.locator("p").textContent()) ?? "";
  expect((ask ?? []).map((q) => q.answer)).toContain(answer);
  await expect(first.locator("p")).toBeVisible();
  await context.close();
});
