import type { Mode, TriggerKind } from "./types";

export const SCRUB = 0.6;
export const MEDIA = {
  desktop: "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
  mobile: "(max-width: 767.98px) and (prefers-reduced-motion: no-preference)",
  wide: "(min-width: 1024px)",
} as const;

export type TriggerVars = { pin: boolean; pinSpacing: boolean; start: string | number; end: string; scrub: number };

const HEADER = 96;
const inline = (end = "top 35%"): TriggerVars => ({ pin: false, pinSpacing: false, start: "top 85%", end, scrub: SCRUB });

export function triggerConfig(o: {
  kind: TriggerKind;
  mode: Mode;
  wide: boolean;
  pinHeight: number;
  viewportHeight: number;
  length?: number;
}): TriggerVars {
  switch (o.kind) {
    case "hero":
      return { pin: false, pinSpacing: false, start: 0, end: "bottom top", scrub: SCRUB };
    case "pinned":
      if (o.mode === "desktop" && o.pinHeight <= o.viewportHeight - HEADER)
        return { pin: true, pinSpacing: true, start: "top top", end: `+=${(o.length ?? 1.5) * 100}%`, scrub: SCRUB };
      return inline();
    case "aside":
      if (o.mode === "desktop" && o.wide)
        return { pin: true, pinSpacing: false, start: `top top+=${HEADER}`, end: "bottom bottom", scrub: SCRUB };
      return inline("bottom 35%");
    default:
      return inline();
  }
}
