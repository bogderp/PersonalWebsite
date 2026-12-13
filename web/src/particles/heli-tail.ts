import { planToWorld, VM, WM } from "./formations/chicago-frame";

export const HELI_SCALE = 5;
// Model metres (forward, right, up) of the tail rotor hub, and its disc radius.
export const TAIL = { f: -8.1, l: 0.4, v: 1.5, r: 1.1 };
// u tags the bake writes and the shader tests; the main rotor owns 0.5 and up.
export const TAIL_U = { blade: 0.3, rim: 0.4, lo: 0.2, hi: 0.5 };
export const TAIL_SPIN_X = 2.5;

/** Tail hub minus the baked hub in shader world units, same math as bakeHeli's hp(): forward is +x, right is +z. */
export function tailHubOffset(): [number, number, number] {
  const [x0, y0, z0] = planToWorld(0, 0, 0);
  const [x, y, z] = planToWorld(TAIL.l * HELI_SCALE, TAIL.f * HELI_SCALE, (TAIL.v * HELI_SCALE) / (VM / WM));
  return [x - x0, y - y0, z - z0];
}
