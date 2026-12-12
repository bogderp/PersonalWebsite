// The fly-by helicopter: bobs, banks and yaws along its lap; u >= 0.5 points are rotor and spin about the hub's
// vertical. Snapped, since a spring would smear a 9 rad/s blade.
export const HELI_SPIN = 9;
export const heli = /* glsl */ `
// x.xyz is the baked hub (nose north, +x); uHeli is its live position and yaw, uHeliB the bank, an on flag, a 0..1
// fade and the nose-down tilt. Body order: bank about the nose, then tilt, then yaw.
// Shared by the main craft and the peer copies; phase offsets the bob so they don't move in lockstep.
vec3 heliAt(vec4 t, vec4 x, float u, vec4 P, vec4 B, float phase) {
  vec3 d = t.xyz - x.xyz;
  if (u >= 0.5) {
    float a = uTime * ${HELI_SPIN.toFixed(1)};
    d.xz = vec2(cos(a) * d.x - sin(a) * d.z, sin(a) * d.x + cos(a) * d.z);
  }
  d.y += 0.012 * sin(uTime * 1.3 + phase) + 0.004 * sin(uTime * 2.9 + 1.0 + phase);
  vec3 at = x.xyz;
  if (B.y > 0.5) {
    float cb = cos(B.x), sb = sin(B.x), cy = cos(P.w), sy = sin(P.w);
    d.yz = vec2(d.y * cb - d.z * sb, d.y * sb + d.z * cb);
    float ct = cos(B.w), st = sin(B.w);
    d.xy = vec2(d.x * ct + d.y * st, d.y * ct - d.x * st);
    d.xz = vec2(d.x * cy - d.z * sy, d.x * sy + d.z * cy);
    at = P.xyz;
  }
  gSnap = 1.0;
  gFade = B.z;
  return at + d;
}
vec3 modeHeli(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  return heliAt(t, x, u, uHeli, uHeliB, 0.0);
}
// Peer copies hide until fed: the baked hub sits on the lap start, so an unfed copy would double the main craft.
vec3 modePeer(int k, vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  vec4 B = uPeerB[k];
  vec3 p = heliAt(t, x, u, uPeer[k], B, 1.7 * float(k + 1));
  gFade = B.y > 0.5 ? B.z : 0.0;
  return p;
}`;
