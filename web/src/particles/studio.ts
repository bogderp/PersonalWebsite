// The `?debug` Studio's live API: one control per live registry param, applied without a reload (STUDIO.md).

export const LIVE_KEYS = ["fireworks", "morph", "intro", "fly", "pilot", "trio", "level", "bikes", "jump", "skyshare", "nameshare", "dustshare"] as const;
export type LiveKey = (typeof LIVE_KEYS)[number];

/** Values are the registry's strings; null is the default (a flag is "" when on). */
export interface LiveControl {
  get(): string | null;
  set(v: string | null): void;
  /** The registry's `again` action: fire, replay or fly there once more with the current value. */
  again?(): void;
  /** Choices known only at run time (fly-by landmarks). */
  options?(): readonly string[];
  /** What it is doing now, shown beside the control. */
  note?(): string;
  /** Why it can't apply on this page or screen; "" when it can. */
  off?(): string;
}

/** The director implements every key, so a new LIVE_KEYS entry fails `npm run check` until it is wired. */
export type Studio = Record<LiveKey, LiveControl>;
