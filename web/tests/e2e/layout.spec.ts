import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { storySchema } from "../../src/content/schemas";
import { flattenStory } from "../../src/lib/story";

const dir = join(process.env.CONTENT_DIR ?? "../content", process.env.CONTENT_SET ?? "example");
const hasPdf = existsSync(join(dir, "resume.pdf"));
const form = flattenStory(storySchema.parse(parse(readFileSync(join(dir, "story.yaml"), "utf8")))).find(
  (f) => f.beat.action === "contact",
)!.anchor;

test("main nav links every page @both", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, href] of [
    ["Work", "/about#work"],
    ["Agents", "/agents"],
    ["About", "/about"],
    ["Contact", `#${form}`],
  ] as const)
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  if (hasPdf) await expect(nav.getByRole("link", { name: "Resume", exact: true })).toHaveAttribute("href", "/resume.pdf");
});

test("paints #08080c whatever the browser prefers @both", async ({ page }) => {
  await page.goto("/");
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await bg()).toBe("rgb(8, 8, 12)");
  }
});

test("keyboard focus is visible @both", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  const o = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return [s.outlineStyle, parseFloat(s.outlineWidth)] as const;
  });
  expect(o[0]).toBe("solid");
  expect(o[1]).toBeGreaterThanOrEqual(3);
});

for (const path of ["/", "/no-such-page"]) {
  test(`no horizontal overflow on ${path} @both`, async ({ page }) => {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("the header is the shared shell on every route @both", async ({ page }) => {
  for (const p of ["/", "/about", "/no-such-page"]) {
    await page.goto(p);
    await expect(page.locator("header.site-header")).toHaveCount(1);
    await expect(page.locator("header.site-header nav").getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      `${p === "/" ? "" : "/"}#${form}`,
    );
    for (const name of ["GitHub", "LinkedIn"])
      await expect(page.locator("header.site-header").getByRole("link", { name })).toHaveCount(1);
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  }
});

for (const width of [320, 375])
  test(`main nav stays one row at ${width}px once Archivo loads @both`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/about");
    await page.evaluate(() => document.fonts.ready);
    const nav = await page.evaluate(() => {
      const items = [...document.querySelectorAll(".site-nav li")].map((li) => li.getBoundingClientRect());
      return { rows: new Set(items.map((r) => Math.round(r.top))).size, right: Math.max(...items.map((r) => r.right)) };
    });
    expect(nav.rows).toBe(1);
    expect(nav.right).toBeLessThanOrEqual(width);
  });

test("header links are at least 44x44 on a phone @both", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const p of ["/", "/no-such-page"]) {
    await page.goto(p);
    const links = page.locator("header.site-header a");
    const n = await links.count();
    expect(n).toBeGreaterThan(5);
    for (let i = 0; i < n; i++) {
      const box = (await links.nth(i).boundingBox())!;
      const label = await links.nth(i).innerText();
      expect(box.width, `${label} width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${label} height`).toBeGreaterThanOrEqual(44);
    }
  }
});
