import type { SceneModule, SceneName, ThreadModule } from "./types";

const KNOWN: SceneName[] = ["signal", "state", "career", "agents", "work", "title"];

export function scenesToLoad(roots: { getAttribute(n: string): string | null }[], reduced: boolean): SceneName[] {
  if (reduced) return [];
  const out: SceneName[] = [];
  for (const r of roots) {
    const name = r.getAttribute("data-scene") as SceneName | null;
    if (r.getAttribute("data-animate") === null || !name || !KNOWN.includes(name) || out.includes(name)) continue;
    out.push(name);
  }
  return out;
}

export function needsThread(names: SceneName[]): boolean {
  return names.includes("signal") && ["state", "career", "agents"].some((n) => names.includes(n as SceneName));
}

export function whenIdle(
  win: {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown;
    setTimeout: (cb: () => void, ms: number) => unknown;
  },
  fn: () => void,
): void {
  if (win.requestIdleCallback) win.requestIdleCallback(fn, { timeout: 2000 });
  else win.setTimeout(fn, 200);
}

const loaders: Record<SceneName, () => Promise<SceneModule>> = {
  signal: () => import("./signal").then((m) => m.scene),
  state: () => import("./state").then((m) => m.scene),
  career: () => import("./career").then((m) => m.scene),
  agents: () => import("./agents").then((m) => m.scene),
  work: () => import("./work").then((m) => m.scene),
  title: () => import("./title").then((m) => m.scene),
};

async function start(): Promise<void> {
  const roots = [...document.querySelectorAll<HTMLElement>("[data-scene][data-animate]")];
  const names = scenesToLoad(roots, false);
  if (names.length === 0) return;
  const withThread = needsThread(names);
  try {
    const [harness, modules, thread] = await Promise.all([
      import("./harness"),
      Promise.all(names.map((n) => loaders[n]())),
      withThread ? import("./thread").then((m) => m.thread) : undefined,
    ]);
    const byName: Partial<Record<SceneName, SceneModule>> = {};
    names.forEach((n, i) => (byName[n] = modules[i]!));
    harness.startHarness(roots, byName, thread as ThreadModule | undefined);
  } catch {
    document.documentElement.dataset.motion = "off";
  }
}

export function boot(): void {
  whenIdle(window, () => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      mq.addEventListener("change", () => !mq.matches && void start(), { once: true });
      return;
    }
    void start();
  });
}
