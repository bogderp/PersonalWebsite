// Chicago's plan-to-world mapping, on its own so the shader's L timetable can use it without the whole formation.
export type Pt = number[];

/** Buckingham Fountain in plan metres from State and Madison; it sits at the world origin. */
export const ORIGIN = [731.8, -690.2] as const;
export const WM = 0.0026;
export const VM = WM * 2.2;
export const GROUND_Y = -0.6;

/** West is -z so the default camera on +z sits over the lake; north is +x. */
export function planToWorld(e: number, n: number, h: number): [number, number, number] {
  return [(n - ORIGIN[1]) * WM, GROUND_Y + h * VM, (e - ORIGIN[0]) * WM];
}
