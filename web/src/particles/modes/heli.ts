import { tailHubOffset, TAIL_SPIN_X, TAIL_U } from "../heli-tail";
// The fly-by helicopter: bobs, banks and yaws along its lap; u >= 0.5 points are rotor and spin about the hub's
// vertical. Snapped, since a spring would smear a 9 rad/s blade.
export const HELI_SPIN = 9;
const tail = tailHubOffset().map((v) => v.toFixed(6));
export const heli = /* glsl */ `
// uHeliC/uPeerC .x is the 0..1 crash scatter.
// x.xyz is the baked hub (nose north, +x); uHeli is its live position and yaw, uHeliB the bank, an on flag, a 0..1
// fade and the nose-down tilt. Body order: bank about the nose, then tilt, then yaw.
// Shared by the main craft and the peer copies; phase offsets the bob so they don't move in lockstep.
vec3 heliAt(vec4 t, vec4 x, float u, vec4 P, vec4 B, float phase, float boom, inout float bright) {
  vec3 d = t.xyz - x.xyz;
  if (u >= 0.5) {
    float a = uTime * ${HELI_SPIN.toFixed(1)};
    d.xz = vec2(cos(a) * d.x - sin(a) * d.z, sin(a) * d.x + cos(a) * d.z);
  }
  if (u >= ${TAIL_U.lo.toFixed(2)} && u < ${TAIL_U.hi.toFixed(2)}) {
    // Tail rotor: spins in the vertical plane about the lateral axis through its hub.
    float a = uTime * ${(HELI_SPIN * TAIL_SPIN_X).toFixed(1)};
    vec3 th = vec3(${tail.join(", ")});
    vec2 r = d.xy - th.xy;
    d.xy = th.xy + vec2(cos(a) * r.x - sin(a) * r.y, sin(a) * r.x + cos(a) * r.y);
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
  if (boom > 0.0) {
    // Crash: seeded per-point burst from the hub, rotor flung farther, spin and sag, a hot flash, gone by ~0.8.
    vec3 h = vec3(hash3(t.xyz * 977.0 + 1.3), hash3(t.xyz * 613.0 + 7.1), hash3(t.xyz * 389.0 + 3.7));
    vec3 dir = normalize(h * 2.0 - 1.0 + 0.6 * normalize(d + 1e-5));
    float ease = 1.0 - pow(1.0 - boom, 2.4);
    float reach = 0.33 * (0.3 + 0.9 * h.x) * (u >= 0.5 ? 1.8 : 1.0);
    float a = (h.y - 0.5) * 9.0 * ease;
    d.xz = vec2(cos(a) * d.x - sin(a) * d.z, sin(a) * d.x + cos(a) * d.z);
    d += dir * reach * ease;
    d.y -= 0.22 * boom * boom * (0.5 + h.z);
    bright += 3.0 * smoothstep(0.0, 0.04, boom) * exp(-boom * 7.0) * (0.5 + h.z);
    gFade *= 1.0 - smoothstep(0.4, 0.8, boom + 0.15 * h.y);
  }
  return at + d;
}
vec3 modeHeli(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  return heliAt(t, x, u, uHeli, uHeliB, 0.0, uHeliC.x, bright);
}
// Peer copies hide until fed: the baked hub sits on the lap start, so an unfed copy would double the main craft.
vec3 modePeer(int k, vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  vec4 B = uPeerB[k];
  vec3 p = heliAt(t, x, u, uPeer[k], B, 1.7 * float(k + 1), uPeerC[k].x, bright);
  if (B.y <= 0.5) gFade = 0.0;
  return p;
}`;
