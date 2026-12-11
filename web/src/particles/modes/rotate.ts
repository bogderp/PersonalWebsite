// Turns about the hub x.xy on the z axis, one turn per WHEEL_TURN_S. u < 0.5 rotates rigidly (rim, spokes); a gondola
// (u >= 0.5, spoke (u - 0.5) * 84 of 42) only follows its pivot, x.z metres-scaled out on that spoke, so it hangs upright.
export const WHEEL_TURN_S = 80;
export const rotate = /* glsl */ `
vec3 modeRotate(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float ang = -6.2831853 * uTime / ${WHEEL_TURN_S.toFixed(1)};
  mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 d = t.xy - x.xy;
  gSnap = 1.0;
  if (u < 0.5) return vec3(x.xy + R * d, t.z);
  float a0 = floor((u - 0.5) * 84.0 + 0.5) * 6.2831853 / 42.0;
  vec2 pivot = vec2(cos(a0), sin(a0)) * x.z;
  return vec3(t.xy + R * pivot - pivot, t.z);
}`;
