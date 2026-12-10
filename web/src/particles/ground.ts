import type { Theme } from "./types";

export const GROUND_HEX = { dark: "#08080c", light: "#f5f3ee" } as const;

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

export const GROUND: Record<Theme, [number, number, number]> = {
  dark: /* @__PURE__ */ rgb(GROUND_HEX.dark),
  light: /* @__PURE__ */ rgb(GROUND_HEX.light),
};
