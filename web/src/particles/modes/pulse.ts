// Bars grow from x.xyz up to t.xyz; each bar's level comes from uPulse and its index in u.
export const pulse = /* glsl */ `
vec3 modePulse(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float bar = floor(u * 24.0);
  float lvl = clamp(uPulse * (0.35 + 0.65 * hash1(bar * 3.7)) + 0.12, 0.0, 1.0);
  bright *= 0.6 + 0.6 * lvl;
  return x.xyz + (t.xyz - x.xyz) * vec3(1.0, lvl, 1.0);
}`;
