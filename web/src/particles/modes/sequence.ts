// A bright head runs the path in order of u and wraps every 4 s.
export const sequence = /* glsl */ `
vec3 modeSequence(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float d = fract(u - uTime / 4.0);
  bright = bright * 0.35 + 1.4 * smoothstep(0.12, 0.0, d);
  return t.xyz;
}`;
