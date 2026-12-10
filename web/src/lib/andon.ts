import { getStatus } from "./api";

export type AndonState = "unknown" | "green" | "amber" | "red";

export function classify(latencyMs: number | null): AndonState {
  if (latencyMs === null) return "red";
  return latencyMs < 800 ? "green" : "amber";
}

export function startPolling(
  onState: (s: AndonState) => void,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): () => void {
  const { intervalMs = 30_000, timeoutMs = 4000 } = opts;
  let inFlight = false;
  let stopped = false;
  let abort: AbortController | null = null;
  let lastStart = -Infinity;

  async function poll() {
    if (inFlight || stopped || document.hidden) return;
    inFlight = true;
    lastStart = performance.now();
    const ctrl = (abort = new AbortController());
    const started = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Race a timer too: a fetch that ignores abort must still turn the light red.
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        ctrl.abort();
        resolve(null);
      }, timeoutMs);
    });
    const request = getStatus(ctrl.signal).then(
      (body) => (body.status === "ok" ? performance.now() - started : null),
      () => null,
    );
    const latency = await Promise.race([request, timeout]);
    clearTimeout(timer);
    inFlight = false;
    if (!stopped) onState(classify(latency));
  }

  const onVisibility = () => {
    if (!document.hidden && performance.now() - lastStart >= intervalMs) void poll();
  };
  document.addEventListener("visibilitychange", onVisibility);
  const id = setInterval(() => void poll(), intervalMs);
  void poll();

  return () => {
    stopped = true;
    clearInterval(id);
    abort?.abort();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
