// How the opening screen splits its dot pool; dust is whatever the name and skyline leave.
export const SKY_RANGE = { min: 0.1, max: 0.7, step: 0.01, def: 0.3 } as const;
export const NAME_RANGE = { min: 0.2, max: 0.8, step: 0.01, def: 0.6 } as const;

export interface OpenSplit {
  sky: number;
  name: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Skyline wins a clash: the name gives way so the three shares never exceed 1. */
export function openSplit(split?: { sky?: number | undefined; name?: number | undefined }): OpenSplit & { dust: number } {
  const sky = clamp(split?.sky ?? SKY_RANGE.def, SKY_RANGE.min, SKY_RANGE.max);
  const name = Math.min(clamp(split?.name ?? NAME_RANGE.def, NAME_RANGE.min, NAME_RANGE.max), 1 - sky);
  return { sky, name, dust: 1 - sky - name };
}
