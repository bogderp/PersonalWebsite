import type { PaletteId, Theme } from "./types";

export type ActColors = Record<Theme, readonly [string, string]>;

// "night" is one shared pair for every act, a quiet ending-credits look for the eggs.
const NIGHT: Record<Theme, readonly [string, string]> = {
  dark: ["#8f9bff", "#4a4fb8"],
  light: ["#2b3590", "#5a4fc4"],
};

const rgb = (hex: string): Float32Array => {
  const v = parseInt(hex.slice(1), 16);
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};

/** Per act, the two rgb colours the shader blends for this theme and palette. */
export function pairsFor(theme: Theme, id: PaletteId, actColors: readonly ActColors[]): Float32Array[][] {
  if (id === "night") {
    const pair = [rgb(NIGHT[theme][0]), rgb(NIGHT[theme][1])];
    return actColors.map(() => pair);
  }
  return actColors.map((c) => c[theme].map(rgb));
}
