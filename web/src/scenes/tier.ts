export type Tier = "high" | "mid" | "low";

const ORDER: Tier[] = ["high", "mid", "low"];
export const WINDOW = 60;
const WINDOW_MS = 1000;
const SLOW_MS = 20;

export const TIERS: Record<Tier, { gl: boolean; afterglow: boolean; maxDpr: number; fps: number }> = {
  high: { gl: true, afterglow: true, maxDpr: 2, fps: 0 },
  mid: { gl: true, afterglow: false, maxDpr: 1.5, fps: 0 },
  low: { gl: false, afterglow: false, maxDpr: 1, fps: 30 },
};

export function pickTier(o: { cores: number; saveData: boolean; mobile: boolean }): Tier {
  if (o.saveData || o.cores <= 2) return "low";
  return o.mobile ? "mid" : "high";
}

// A full window is required so one hitch at load cannot demote the tier. The 1 s cap keeps
// slow devices, whose 60 frames would take seconds, from waiting that long to step down.
export function slowWindow(frameMs: number[], slowMs: number): boolean {
  const recent: number[] = [];
  let span = 0;
  for (let i = frameMs.length - 1; i >= 0 && recent.length < WINDOW && span < WINDOW_MS; i--) {
    recent.push(frameMs[i]!);
    span += frameMs[i]!;
  }
  if (recent.length < WINDOW && span < WINDOW_MS) return false;
  return recent.sort((a, b) => a - b)[recent.length >> 1]! > slowMs;
}

export function stepDown(t: Tier, frameMs: number[]): Tier {
  if (!slowWindow(frameMs, SLOW_MS)) return t;
  return ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)]!;
}
