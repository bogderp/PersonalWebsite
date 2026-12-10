import { expect, type Locator, type Page } from "@playwright/test";

export async function waitForMotion(page: Page, mode: "desktop" | "mobile"): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-motion", mode, { timeout: 10_000 });
}

export async function jsResources(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((e) => new URL(e.name).pathname)
      .filter((p) => p.endsWith(".js"))
      .sort(),
  );
}

export async function scrollThrough(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  for (let i = 0; i < 600; i++) {
    const atEnd = await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
    if (atEnd) break;
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(1000);
}

export async function frameSnapshot(root: Locator): Promise<{ opacity: string; transform: string }[]> {
  return root.evaluate((el) => {
    const identity = /^(none|matrix\(1,0,0,1,0,0\)|translate\(0(px)?(,0(px)?)?\)|scale\(1(,1)?\)|rotate\(0(deg)?\))$/;
    const norm = (t: string) => {
      const flat = t.replace(/\s+/g, "");
      return identity.test(flat) || flat === "" ? "none" : flat;
    };
    const nodes = [el, ...el.querySelectorAll("*")].filter(
      (n) => n.tagName.toLowerCase() !== "canvas" && !n.closest("[data-motion-only]"),
    );
    return nodes.map((n) => {
      const cs = getComputedStyle(n);
      const attr = n.getAttribute("transform");
      const attrNorm = attr === null ? "none" : norm(attr);
      return { opacity: cs.opacity, transform: attrNorm !== "none" ? attrNorm : norm(cs.transform) };
    });
  });
}

export async function layoutWrites(
  page: Page,
  run: () => Promise<void>,
): Promise<{ layout: string[]; d: number; seen: number }> {
  await page.evaluate(() => {
    const LAYOUT =
      /^(width|height|min-|max-|top|left|right|bottom|margin|padding|border-(top|right|bottom|left)?-?width|display|position|flex|grid|gap|font-size|font-stretch|line-height|letter-spacing|inset)/;
    const parse = (s: string | null) =>
      new Map((s ?? "").split(";").map((p) => p.split(/:(.*)/s).map((x) => x.trim()) as [string, string]).filter(([k]) => k));
    const w = window as unknown as { __lw: { layout: Set<string>; d: number; seen: number; mo: MutationObserver } };
    const state = { layout: new Set<string>(), d: 0, seen: 0, mo: undefined as unknown as MutationObserver };
    state.mo = new MutationObserver((records) => {
      for (const r of records) {
        const t = r.target as Element;
        if (t.tagName.toLowerCase() === "canvas" || t.closest("[data-motion-only]")) continue;
        if (!t.closest("[data-animate]")) continue;
        if (r.attributeName === "d") state.d++;
        else if (r.attributeName === "style") {
          state.seen++;
          const before = parse(r.oldValue);
          const after = parse(t.getAttribute("style"));
          for (const k of new Set([...before.keys(), ...after.keys()]))
            if (before.get(k) !== after.get(k) && LAYOUT.test(k)) state.layout.add(k);
        }
      }
    });
    state.mo.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["style", "d"],
    });
    w.__lw = state;
  });
  await run();
  return page.evaluate(() => {
    const w = window as unknown as { __lw: { layout: Set<string>; d: number; seen: number; mo: MutationObserver } };
    w.__lw.mo.takeRecords();
    w.__lw.mo.disconnect();
    return { layout: [...w.__lw.layout].sort(), d: w.__lw.d, seen: w.__lw.seen };
  });
}

export async function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        const add = (list: PerformanceEntryList) => {
          for (const e of list as unknown as { value: number; hadRecentInput: boolean }[])
            if (!e.hadRecentInput) sum += e.value;
        };
        const po = new PerformanceObserver((l) => add(l.getEntries()));
        po.observe({ type: "layout-shift", buffered: true });
        setTimeout(() => {
          add(po.takeRecords());
          po.disconnect();
          resolve(sum);
        }, 100);
      }),
  );
}
