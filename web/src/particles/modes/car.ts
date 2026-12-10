// Drives from t.xyz along x.xyz (its street segment) and wraps; hue < 0.5 is a headlight, else a tail light.
// Segments are short so the wrap's spring snap stays small; brightness fades out at both ends to hide it.
export const car = /* glsl */ `
vec3 modeCar(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float len = max(length(x.xyz), 1e-3);
  float s = fract(u + uTime * 0.075 * (0.7 + 0.6 * hash1(id * 4.1)) / len);
  bright *= smoothstep(0.0, 0.12, s) * smoothstep(1.0, 0.88, s);
  gTint = vec4(hue < 0.5 ? vec3(1.0, 0.86, 0.62) : vec3(1.0, 0.16, 0.08), 1.0);
  return t.xyz + x.xyz * s;
}`;
