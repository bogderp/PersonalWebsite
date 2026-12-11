import { slowWindow } from "./slow-window";

// Resolution first, then particle count; levels only ever step down to avoid oscillating.
export const LEVELS: { dpr: number; frac: number }[] = [
  { dpr: 3, frac: 1 },
  { dpr: 1.5, frac: 1 },
  { dpr: 1.25, frac: 0.75 },
  { dpr: 1, frac: 0.55 },
  { dpr: 1, frac: 0.4 },
];

export function startQuality(o: {
  software: boolean;
  saveData: boolean;
  cores: number;
  small: boolean;
  coarse: boolean;
}): { size: 320 | 192; level: number; maxDpr: number } {
  if (o.software || o.saveData || o.cores <= 2) return { size: 192, level: LEVELS.length - 1, maxDpr: 1 };
  // Phones start at full detail; nextLevel steps down if one can't keep up.
  if (o.small || o.coarse) return { size: 320, level: 0, maxDpr: 3 };
  return { size: 320, level: 0, maxDpr: 2 };
}

export function nextLevel(level: number, frameMs: number[], refreshMs: number): number {
  if (!slowWindow(frameMs, Math.max(1.3 * refreshMs, 8.3))) return level;
  return Math.min(level + 1, LEVELS.length - 1);
}
