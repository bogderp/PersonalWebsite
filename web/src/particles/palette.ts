import type { PaletteId } from "./types";

export type ActColors = readonly [string, string];

// "night" is one shared pair for every act, a quiet ending-credits look for the eggs.
const NIGHT = ["#8f9bff", "#4a4fb8"] as const;

const rgb = (hex: string): Float32Array => {
  const v = parseInt(hex.slice(1), 16);
  return new Float32Array([((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]);
};

/** Per act, the two rgb colours the shader blends for this palette. */
export function pairsFor(id: PaletteId, actColors: readonly ActColors[]): Float32Array[][] {
  if (id === "night") {
    const pair = [rgb(NIGHT[0]), rgb(NIGHT[1])];
    return actColors.map(() => pair);
  }
  return actColors.map((c) => c.map(rgb));
}
