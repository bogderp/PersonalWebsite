import { WM } from "../formations/chicago-frame";

/** Share of built cyclists shown when the Studio's `bikes` control is unset. */
export const BIKES_DEFAULT = 0.6;
/** The Studio's `bikes` values as shares of the built riders. */
export const BIKES_LEVELS: Record<string, number> = { off: 0, light: 0.3, busy: 1 };
/** Cyclist speed in world units per second (about 11 m/s here, a bit over 2x real, like the cars). */
const SPEED = 0.028;
/** Seen metres between a rider's trailing dots. */
export const BIKE_TRAIL_M = 7;

// A cyclist is points on one chord of the Lakefront Trail: rider (0), wheels (1), trailing sparks (2-4). aux xz is the chord,
// aux y the part (x 1e-4), t the start, u the rider's key (phase, jersey, and whether uBikes shows it).
export const bike = /* glsl */ `
uniform float uBikes;
vec3 modeBike(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float len = max(length(x.xz), 1e-3);
  float part = floor(x.y * 1e4 + 0.5);
  float sp = ${SPEED} * (0.7 + 0.6 * hash3(vec3(x.x, x.z, 1.0)));
  float key = hash1(floor(u * 997.0));
  float back = (part > 1.5 && part < 4.5 ? part - 1.0 : 0.0) * ${(BIKE_TRAIL_M * WM).toFixed(5)} / len;
  float s = fract(u + uTime * sp / len - back);
  float keep = step(key, uBikes);
  vec3 jersey = vec3(1.0, 0.18, 0.5);
  float c = floor(hash1(key * 71.3) * 6.0);
  if (c < 1.0) jersey = vec3(1.0, 0.85, 0.1);
  else if (c < 2.0) jersey = vec3(0.1, 0.95, 1.0);
  else if (c < 3.0) jersey = vec3(1.0, 0.45, 0.05);
  else if (c < 4.0) jersey = vec3(0.55, 1.0, 0.2);
  else if (c < 5.0) jersey = vec3(1.0, 1.0, 1.0);
  gTint = vec4(part > 5.5 ? vec3(1.0, 0.1, 0.05) : part > 4.5 ? vec3(1.0, 0.98, 0.85) : part < 0.5 ? jersey : part < 1.5 ? vec3(0.7, 0.82, 1.0) : jersey, 1.0);
  bright *= edge(s, 0.1, 0.9) * keep * (part < 0.5 || part > 4.5 ? 1.0 : part < 1.5 ? 0.7 : 0.55 / part);
  gFade = keep;
  gGlow = part < 1.5 || part > 4.5 ? 0.6 * keep : 0.0;
  gSnap = 1.0;
  return t.xyz + vec3(x.x, 0.0, x.z) * s;
}`;
