// Parabolic water loop: launch velocity x.xyz from t.xyz, gravity 6; it loops on landing at launch height.
export const fountain = /* glsl */ `
vec3 modeFountain(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float ph = fract(u + uTime * 0.37);
  float s = ph * max(x.y, 0.1) / 3.0;
  bright *= smoothstep(0.0, 0.08, ph) * smoothstep(1.0, 0.85, ph);
  return t.xyz + x.xyz * s - vec3(0.0, 3.0 * s * s, 0.0);
}`;
