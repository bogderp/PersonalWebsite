import { slowWindow } from "./slow-window";

// Resolution first, then particle count; levels only ever step down to avoid oscillating.
export const LEVELS: { dpr: number; frac: number }[] = [
  { dpr: 3, frac: 1 },
  { dpr: 1.5, frac: 1 },
  { dpr: 1.25, frac: 0.75 },
  { dpr: 1, frac: 0.55 },
  { dpr: 1, frac: 0.4 },
];

export type Size = 1024 | 512 | 320 | 192;

/** 512 holds every fly-by landmark in full detail at once; only roomy desktops get it (weak iGPUs, <8 threads or <8 GB stay at 320). */
export function startQuality(o: {
  software: boolean;
  saveData: boolean;
  cores: number;
  small: boolean;
  coarse: boolean;
  memory?: number | undefined;
  renderer?: string | undefined;
  pin?: Size | undefined;
}): { size: Size; level: number; maxDpr: number } {
  if (o.software || o.saveData || o.cores <= 2) return { size: o.pin ?? 192, level: LEVELS.length - 1, maxDpr: 1 };
  // Phones start at full detail; nextLevel steps down if one can't keep up.
  if (o.small || o.coarse) return { size: o.pin ?? 320, level: 0, maxDpr: 3 };
  const roomy = o.cores >= 8 && (o.memory ?? 8) >= 8 && !/intel.*\b(u?hd)\b/i.test(o.renderer ?? "");
  return { size: o.pin ?? (roomy ? 512 : 320), level: 0, maxDpr: 2 };
}

export function nextLevel(level: number, frameMs: number[], refreshMs: number): number {
  if (!slowWindow(frameMs, Math.max(1.3 * refreshMs, 8.3))) return level;
  return Math.min(level + 1, LEVELS.length - 1);
}
