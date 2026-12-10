import { slowWindow } from "../particles/slow-window";

export { slowWindow, WINDOW } from "../particles/slow-window";

export type Tier = "high" | "mid" | "low";

const ORDER: Tier[] = ["high", "mid", "low"];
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

export function stepDown(t: Tier, frameMs: number[]): Tier {
  if (!slowWindow(frameMs, SLOW_MS)) return t;
  return ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)]!;
}
