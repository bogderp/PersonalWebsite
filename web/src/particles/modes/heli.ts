// The fly-by helicopter: bobs, banks and yaws along its lap; u >= 0.5 points are rotor and spin about the hub's
// vertical. Snapped, since a spring would smear a 9 rad/s blade.
export const HELI_SPIN = 9;
export const heli = /* glsl */ `
// x.xyz is the baked hub (nose north, +x); uHeli is its live position and yaw, uHeliB the bank, an on flag, a 0..1
// fade and the nose-down tilt. Body order: bank about the nose, then tilt, then yaw.
vec3 modeHeli(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  vec3 d = t.xyz - x.xyz;
  if (u >= 0.5) {
    float a = uTime * ${HELI_SPIN.toFixed(1)};
    d.xz = vec2(cos(a) * d.x - sin(a) * d.z, sin(a) * d.x + cos(a) * d.z);
  }
  d.y += 0.012 * sin(uTime * 1.3) + 0.004 * sin(uTime * 2.9 + 1.0);
  vec3 at = x.xyz;
  if (uHeliB.y > 0.5) {
    float cb = cos(uHeliB.x), sb = sin(uHeliB.x), cy = cos(uHeli.w), sy = sin(uHeli.w);
    d.yz = vec2(d.y * cb - d.z * sb, d.y * sb + d.z * cb);
    float ct = cos(uHeliB.w), st = sin(uHeliB.w);
    d.xy = vec2(d.x * ct + d.y * st, d.y * ct - d.x * st);
    d.xz = vec2(d.x * cy - d.z * sy, d.x * sy + d.z * cy);
    at = uHeli.xyz;
  }
  gSnap = 1.0;
  gFade = uHeliB.z;
  return at + d;
}`;
