import { expect, READY, type Page } from "../fixtures";

export interface Load {
  id: string;
  buildKey: string;
}

/** Records every `formation:load` the director emits; call before `page.goto`. */
export async function trackLoads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __loads: Load[] };
    w.__loads = [];
    addEventListener("formation:load", (e) => w.__loads.push((e as CustomEvent<Load>).detail));
  });
}

export const loads = (page: Page): Promise<Load[]> => page.evaluate(() => (window as unknown as { __loads: Load[] }).__loads.slice());

/** Waits until every build key has loaded, then checks none loaded twice. */
export async function expectLoadedOnce(page: Page, keys: string[], timeout = READY): Promise<void> {
  await expect
    .poll(async () => (await loads(page)).map((l) => l.buildKey), { timeout, message: `formation:load for ${keys.join(", ")}` })
    .toEqual(expect.arrayContaining(keys));
  const seen = (await loads(page)).map((l) => l.buildKey);
  for (const k of keys) expect(seen.filter((s) => s === k), `${k} loaded once`).toHaveLength(1);
}
