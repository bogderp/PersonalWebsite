// Drops from t.xyz by x.y over about 4 s, fading in and out, then loops.
export const fall = /* glsl */ `
vec3 modeFall(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float ph = fract(u + uTime * (0.2 + 0.1 * hash1(id)));
  bright *= smoothstep(0.0, 0.12, ph) * smoothstep(1.0, 0.8, ph);
  return t.xyz - vec3(0.0, x.y * ph, 0.0);
}`;
