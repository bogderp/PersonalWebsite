// ?trio= spike: model slots in 16 x 9 grid units (y up), shared by the build and the shader pivots.
export interface Slot { x: number; y: number; s: number; yaw?: number }

export const TRIO_NAMES = ["stage", "stairs", "spot"] as const;

export const TRIO_LAYOUTS: Record<(typeof TRIO_NAMES)[number], Slot[]> = {
  stage: [{ x: -5.3, y: 2.3, s: 0.78 }, { x: 0, y: 1.3, s: 1.0 }, { x: 5.3, y: 2.3, s: 0.78 }],
  stairs: [{ x: -4.9, y: 3.0, s: 0.58 }, { x: 4.3, y: 0.45, s: 0.72 }, { x: -4.9, y: -3.25, s: 0.52 }],
  spot: [{ x: -5.7, y: 2.3, s: 0.66, yaw: 0.8 }, { x: 0, y: 1.9, s: 1.1 }, { x: 5.7, y: 2.3, s: 0.66, yaw: -0.8 }],
};

const variantOf = (q: string | null) => (q === "row" ? -1 : q === null ? 1 : TRIO_NAMES.indexOf(q as (typeof TRIO_NAMES)[number]));
// Main thread only: workers have no page query, and remapTrio runs before a frame crosses to one.
let variant = typeof document === "undefined" ? -1 : variantOf(new URLSearchParams(location.search).get("trio"));

/** Variant index 0..2 (stairs by default), or -1 for ?trio=row. */
export const trioVariant = () => variant;
/** The Studio's trio control; two-up.ts re-classes the grids to match. */
export const setTrioVariant = (q: string | null) => (variant = variantOf(q));

/** Model (0..2) whose copy is hovered or focused, -1 for none; the rest dim. */
let focus = -1;
export const setTrioFocus = (i: number) => { focus = i; };

/** Shader group code for a variant: 3 is the plain triptych, 4+ the variants. */
export const groupFor = (v: number) => 4 + v;

export function trioPivotGlsl(): string {
  const f = (n: number) => n.toFixed(3);
  const rows = TRIO_NAMES.map((name, v) => {
    const s = TRIO_LAYOUTS[name];
    return `  if (g < ${f(groupFor(v) + 0.5)}) return i < 0.5 ? vec3(${f(s[0]!.x)}, ${f(s[0]!.y)}, 0.0) : i < 1.5 ? vec3(${f(s[1]!.x)}, ${f(s[1]!.y)}, 0.0) : vec3(${f(s[2]!.x)}, ${f(s[2]!.y)}, 0.0);`;
  });
  return `vec3 trioPivot(float g, float i) {\n${rows.join("\n")}\n  return vec3(0.0);\n}`;
}

/** The host rewrites group 3 before the frame crosses to the engine worker. */
export function remapTrio<T extends { a: { group?: number }; b: { group?: number } }>(f: T): T {
  const v = trioVariant();
  if (v < 0) return f;
  // Focus rides in the tens digit (+1) so the shader can dim the other models.
  const g = groupFor(v) + 10 * (focus + 1);
  if (f.a.group === 3) f.a.group = g;
  if (f.b.group === 3) f.b.group = g;
  return f;
}
