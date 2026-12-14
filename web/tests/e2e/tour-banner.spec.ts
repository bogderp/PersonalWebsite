import { expect, test, type Page } from "@playwright/test";
import { stubStatus } from "./helpers/api";

const FIRST = 60_000;
// Mirrors the fly-by landmarks' labels in formations/chicago.ts.
const NAMES = /^(Buckingham Fountain|Millennium Park|Centennial Wheel|Willis Tower|John Hancock Center|Trump Tower|Field Museum|Shedd Aquarium|Adler Planetarium|Marina City|Wrigley Building|Merchandise Mart|Art Institute|Soldier Field)$/;
// The one documented exception: towers stand between the camera and the whole building for the whole pass.

const banner = (page: Page) => page.locator(".tour-banner");
const shown = (page: Page) => banner(page).evaluate((el) => (getComputedStyle(el).visibility === "visible" ? (el as HTMLElement).dataset.name ?? "" : ""));

interface Geo { key: string; name: string; kind: string; phase: string; t: number; shot: string; booked: string; box: DOMRect; foot: DOMRect; copy: DOMRect; header: DOMRect; vis: boolean; vw: number; vh: number }
const geo = (page: Page): Promise<Geo> =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".tour-banner")!;
    const r = (s: string) => el.querySelector(s)!.getBoundingClientRect().toJSON();
    return {
      key: el.dataset.key ?? "",
      name: el.dataset.name ?? "",
      kind: el.dataset.kind ?? "",
      phase: el.dataset.phase ?? "",
      t: Number(el.dataset.t ?? 0),
      shot: document.querySelector<HTMLElement>("canvas#particles")!.dataset.shot ?? "",
      booked: el.dataset.booked ?? "",
      box: r(".tb-box"),
      foot: r(".tb-foot"),
      copy: document.querySelector('article.beat[data-camera="fly"] .beat-copy')!.getBoundingClientRect().toJSON(),
      header: document.querySelector(".site-header")!.getBoundingClientRect().toJSON(),
      vis: getComputedStyle(el).visibility === "visible" && !!el.dataset.name,
      vw: innerWidth,
      vh: innerHeight,
    };
  });
const inside = (r: DOMRect, g: Geo) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.width <= g.vw + 0.5 && r.y + r.height <= g.vh + 0.5;
const over = (r: DOMRect, c: DOMRect) => r.x < c.right && r.right > c.x && r.y < c.bottom && r.bottom > c.y;

async function onBeat(page: Page, camera: "fly" | "overview") {
  await page.evaluate((c) => document.querySelector(`article.beat[data-camera="${c}"]`)!.scrollIntoView({ block: "start" }), camera);
}

test.describe("fly-by survey tag @real", () => {
  test.beforeEach(async ({ page }) => {
    await stubStatus(page);
    // A faster tour, so many named stops come round within the test's time.
    await page.addInitScript(() => addEventListener("particles:ready", (e) => (e as CustomEvent<{ slow(f: number): void }>).detail.slow(2.5)));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "on", { timeout: FIRST });
  });

  test("tags every named stop it presents, in view and clear of the copy", async ({ page }) => {
    test.setTimeout(150_000);
    await onBeat(page, "fly");
    await expect(page.locator("canvas#particles")).toHaveAttribute("data-flight", /.+/, { timeout: FIRST });
    const booked = new Map<string, string>();
    const seen = new Map<string, Set<string>>();
    let holds = 0, last = 0;
    const until = Date.now() + 70_000;
    while (Date.now() < until) {
      const g = await geo(page);
      for (const e of g.booked.split(" ").filter(Boolean)) booked.set(e.split(":")[0]!, e);
      last = Math.max(last, g.t);
      if (g.vis) {
        expect(g.name).toMatch(NAMES);
        // Only the stop the camera is presenting: its approach and pass, never the next transit.
        expect(g.shot.split(":")[0], `${g.key} shown during ${g.shot}`).toBe(g.key);
        expect(inside(g.foot, g), `${g.key} foot in view`).toBe(true);
        expect(over(g.foot, g.copy), `${g.key} foot clear of the copy`).toBe(false);
        if (g.phase !== "post") {
          expect(inside(g.box, g), `${g.key} box in view`).toBe(true);
          expect(over(g.box, g.copy), `${g.key} box clear of the copy`).toBe(false);
          expect(over(g.box, g.header), `${g.key} box clear of the header`).toBe(false);
        }
        if (g.phase === "hold") holds++;
        const id = [...booked.keys()].find((k) => {
          const [key, w] = k.split("@");
          const [a, b] = w!.split("-").map(Number);
          return key === g.key && g.t >= a! - 0.1 && g.t <= b! + 0.1;
        });
        if (id) (seen.get(id) ?? seen.set(id, new Set()).get(id)!).add(g.kind);
      }
      await page.waitForTimeout(80);
    }
    expect(holds).toBeGreaterThan(10);
    // Every stop whose focus window has passed was tagged (or excused), and the tag was seen on screen.
    const done = [...booked.entries()].filter(([k]) => Number(k.split("@")[1]!.split("-")[1]) < last - 0.5 && Number(k.split("@")[1]!.split("-")[0]) > 0.5);
    expect(done.length).toBeGreaterThan(5);
    for (const [k, e] of done) {
      expect(e, `${k} booked`).not.toMatch(/skip/);
      expect(seen.has(k), `${k} shown (${e})`).toBe(true);
    }
  });

  test("leaves with the beat and never shows on another one", async ({ page }) => {
    await onBeat(page, "fly");
    await expect.poll(() => shown(page), { timeout: 80_000, intervals: [100] }).toMatch(NAMES);
    await onBeat(page, "overview");
    await expect.poll(() => shown(page), { timeout: 1500, intervals: [50] }).toBe("");
    for (let i = 0; i < 20; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    for (let i = 0; i < 8; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
  });

  test("hides while the helicopter is hand-flown", async ({ page }) => {
    await onBeat(page, "fly");
    await expect(page.locator("html")).toHaveAttribute("data-egg-here", "pilot", { timeout: FIRST });
    await expect.poll(() => shown(page), { timeout: 80_000, intervals: [100] }).toMatch(NAMES);
    await expect(async () => {
      await page.keyboard.type("fly", { delay: 60 });
      await expect(page.locator("html")).toHaveAttribute("data-flying", "", { timeout: 1500 });
    }).toPass({ timeout: 30_000 });
    // The tag hides on the next frame, which software GL (CI) can hold past the first read.
    await expect.poll(() => shown(page), { timeout: 2000, intervals: [50] }).toBe("");
    for (let i = 0; i < 40; i++) {
      expect(await shown(page)).toBe("");
      await page.waitForTimeout(250);
    }
  });
});
