// Burst along x.xyz that decays over 1.5 s, then restarts.
export const spray = /* glsl */ `
vec3 modeSpray(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float ph = fract(uTime / 1.5 + u);
  bright *= 1.0 - ph;
  return t.xyz + x.xyz * (1.0 - exp(-4.5 * ph));
}`;
