import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const set = process.env.CONTENT_SET ?? "example";
const root = fileURLToPath(new URL(`../../${process.env.CONTENT_DIR ?? "../content"}/${set}/work/`, import.meta.url));

const works = readdirSync(root)
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const raw = readFileSync(root + f, "utf8");
    const [, front = "", body = ""] = raw.split(/^---\s*$/m);
    const data = parse(front) as { title: string; stack: string[]; visual_alt: string; order: number };
    const h2s = [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1]!.trim());
    return { id: f.replace(/\.md$/, ""), ...data, h2s };
  })
  .sort((a, b) => a.order - b.order);

for (const w of works.slice(0, 1)) {
  test(`${w.id} body headings keep space above the paragraph that follows`, async ({ page }) => {
    await page.goto(`/work/${w.id}`);
    const gaps = await page.locator(".prose h2").evaluateAll((hs) =>
      hs.map((h) => (h.nextElementSibling!.getBoundingClientRect().top - h.getBoundingClientRect().bottom)),
    );
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(8);
  });
}

for (const w of works) {
  test(`${w.id} page shows title, visual, stack and body headings`, async ({ page }) => {
    await page.goto(`/work/${w.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(w.title);
    await expect(page.getByRole("img", { name: w.visual_alt })).toBeVisible();
    await expect(page.getByText(w.stack.join(", "))).toBeVisible();
    for (const h of w.h2s) await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
    await expect(page.getByRole("link", { name: "Next case study" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to all work" })).toHaveAttribute("href", "/#work");
  });
}

test("next case study wraps from the last entry to the first", async ({ page }) => {
  const last = works.at(-1)!;
  await page.goto(`/work/${last.id}`);
  await page.getByRole("link", { name: "Next case study" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(works[0]!.title);
});

for (const w of works) {
  test(`${w.id} does not overflow horizontally`, async ({ page }) => {
    await page.goto(`/work/${w.id}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no violations on a work page in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`/work/${works[0]!.id}`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("visuals are static palette SVGs", async ({ page }) => {
  for (const w of works) {
    await page.goto(`/work/${w.id}`);
    await expect(page.locator("[data-scene], [data-animate], canvas")).toHaveCount(0);
    const paint = await page.evaluate(() => {
      const probe = document.createElement("i");
      const resolve = (v: string) => {
        probe.style.color = `var(${v})`;
        document.body.append(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      };
      const pair = [resolve("--c1"), resolve("--c2")];
      const svg = document.querySelector("svg.work-visual")!;
      const used = [...svg.querySelectorAll("*")].flatMap((el) => {
        const cs = getComputedStyle(el);
        return [cs.stroke, cs.fill];
      });
      return { pair, hit: used.some((u) => pair.includes(u)) };
    });
    expect(paint.hit, `${w.id} uses --c1/--c2`).toBe(true);
  }
});

test("loads no scene or animation JavaScript", async ({ page }) => {
  const js: string[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js")) js.push(r.url());
  });
  await page.goto(`/work/${works[0]!.id}`);
  await page.waitForLoadState("networkidle");
  expect(js.filter((u) => /signal|state|career|agents|work|title|gsap|lenis|engine/i.test(u))).toEqual([]);
});

test("keeps the view-transition names", async ({ page }) => {
  const w = works[0]!;
  await page.goto(`/work/${w.id}`);
  const names = await page.evaluate(() => ({
    h1: getComputedStyle(document.querySelector("h1")!).viewTransitionName,
    svg: getComputedStyle(document.querySelector("svg.work-visual")!).viewTransitionName,
  }));
  expect(names).toEqual({ h1: `work-title-${w.id}`, svg: `work-visual-${w.id}` });
});
