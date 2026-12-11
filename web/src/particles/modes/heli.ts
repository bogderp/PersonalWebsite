// The fly-by helicopter: the whole craft bobs and sways; u >= 0.5 points are rotor and spin about the vertical
// through the hub (x.xz, world). Snapped, since a spring would smear a 9 rad/s blade.
export const HELI_SPIN = 9;
export const heli = /* glsl */ `
vec3 modeHeli(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  vec3 p = t.xyz;
  if (u >= 0.5) {
    float a = uTime * ${HELI_SPIN.toFixed(1)};
    vec2 d = p.xz - x.xz;
    p.xz = x.xz + vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y);
  }
  p.y += 0.012 * sin(uTime * 1.3) + 0.004 * sin(uTime * 2.9 + 1.0);
  p.xz += 0.006 * vec2(sin(uTime * 0.9), cos(uTime * 0.7));
  gSnap = 1.0;
  return p;
}`;
