// How the opening screen splits its dot pool; dust is whatever the name and skyline leave.
export const SHARE_RANGE = { min: 0, max: 1, step: 0.01 } as const;
export const SKY_RANGE = { ...SHARE_RANGE, def: 0.6 } as const;
export const NAME_RANGE = { ...SHARE_RANGE, def: 0.3 } as const;
export const DUST_RANGE = { ...SHARE_RANGE, def: 0.1 } as const;

export interface OpenSplit {
  sky: number;
  name: number;
}

export type ShareKey = "sky" | "name" | "dust";
export type Shares = Record<ShareKey, number>;
/** At most one share is pinned at a time. */
export type Locked = ShareKey | null;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const KEYS: readonly ShareKey[] = ["sky", "name", "dust"];

/** Skyline wins a clash: the name gives way so the three shares never exceed 1. */
export function openSplit(split?: { sky?: number | undefined; name?: number | undefined }): OpenSplit & { dust: number } {
  const sky = clamp(split?.sky ?? SKY_RANGE.def, 0, 1);
  const name = Math.min(clamp(split?.name ?? NAME_RANGE.def, 0, 1), 1 - sky);
  return { sky, name, dust: Math.max(0, 1 - sky - name) };
}

/**
 * Moves `key` to `to` and shifts the unlocked others so the three stay at 1.00 (hundredths, so no float drift).
 * With no lock the two others share the change in proportion to what they hold; the locked one never moves.
 */
export function rebalance(cur: Shares, key: ShareKey, to: number, locked: Locked): Shares {
  const c: Shares = { sky: Math.round(cur.sky * 100), name: Math.round(cur.name * 100), dust: Math.round(cur.dust * 100) };
  const out = { ...c };
  const others = KEYS.filter((k) => k !== key);
  const free = others.filter((k) => k !== locked);
  if (locked === key) return cur;
  const fixed = locked ? c[locked] : 0;
  const v = clamp(Math.round(to * 100), 0, 100 - fixed);
  out[key] = v;
  const rest = 100 - v - fixed;
  if (free.length === 1) out[free[0]!] = rest;
  else {
    const [a, b] = free as [ShareKey, ShareKey];
    const held = c[a] + c[b];
    out[a] = held > 0 ? Math.round((rest * c[a]) / held) : Math.ceil(rest / 2);
    out[b] = rest - out[a];
  }
  return { sky: out.sky / 100, name: out.name / 100, dust: out.dust / 100 };
}
