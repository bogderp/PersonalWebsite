import { GROUND_HEX } from "../particles/ground";

// Both themes follow the system setting; there is no toggle.
export const THEME = {
  dark: { ground: GROUND_HEX.dark, text: "#ecebe6", muted: "#a3a29c" },
  light: { ground: GROUND_HEX.light, text: "#16161c", muted: "#5c5b57" },
} as const;
