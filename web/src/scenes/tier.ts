export type Tier = "high" | "mid" | "low";

const ORDER: Tier[] = ["high", "mid", "low"];
const WINDOW = 60;
const SLOW_MS = 20;

export const TIERS: Record<Tier, { gl: boolean; afterglow: boolean; maxDpr: number; fps: number }> = {
  high: { gl: true, afterglow: true, maxDpr: 2, fps: 0 },
  mid: { gl: true, afterglow: false, maxDpr: 1.5, fps: 0 },
  low: { gl: false, afterglow: false, maxDpr: 1, fps: 30 },
};

export function pickTier(o: { dpr: number; cores: number; saveData: boolean; mobile: boolean }): Tier {
  if (o.saveData || o.cores <= 2) return "low";
  return o.mobile ? "mid" : "high";
}

// A full window is required so one hitch at load cannot demote the tier.
export function stepDown(t: Tier, frameMs: number[]): Tier {
  const recent = frameMs.slice(-WINDOW);
  if (recent.length < WINDOW) return t;
  const median = [...recent].sort((a, b) => a - b)[WINDOW >> 1]!;
  if (median <= SLOW_MS) return t;
  return ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)]!;
}
