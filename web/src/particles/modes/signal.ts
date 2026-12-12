// A status light: amber (hue < 0.5) or red turns green as the 7 s cycle passes u, so a line whose u
// runs along it greens from one end; all reset together. Fixed tones read as status in both themes.
export const signal = /* glsl */ `
vec3 modeSignal(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float c = fract(uTime / 7.0), at = 0.2 + u * 0.55;
  float on = smoothstep(at, at + 0.03, c) * (1.0 - smoothstep(0.94, 0.99, c));
  vec3 from = hue < 0.5 ? vec3(1.0, 0.62, 0.1) : vec3(1.0, 0.18, 0.14);
  gTint = vec4(mix(from, vec3(0.22, 0.92, 0.38), on), 1.0);
  bright *= 0.85 + 0.35 * on;
  return t.xyz;
}`;
