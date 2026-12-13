export const GROUND_HEX = "#08080c";

export const GROUND: [number, number, number] = [
  parseInt(GROUND_HEX.slice(1, 3), 16) / 255,
  parseInt(GROUND_HEX.slice(3, 5), 16) / 255,
  parseInt(GROUND_HEX.slice(5, 7), 16) / 255,
];
