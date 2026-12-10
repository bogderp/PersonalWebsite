// Slides from t.xyz to x.xyz along a raised arc as uBeat passes u; hue picks the flag tone (hue * 3).
export const travel = /* glsl */ `
vec3 modeTravel(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float s = smoothstep(0.0, 1.0, clamp((uBeat - u * 0.7) / 0.3, 0.0, 1.0));
  vec3 d = x.xyz - t.xyz;
  vec3 p = mix(t.xyz, x.xyz, s) + vec3(0.0, sin(3.14159 * s) * length(d) * 0.3, 0.0);
  int k = int(min(2.0, floor(hue * 3.0)));
  gTint = vec4(uAlt[k], 1.0 - s);
  return p;
}`;
