/** Landing time steps packed into u: k = flight time over the time to fall back to launch height. */
const K_MIN = 0.5;
const K_STEP = 0.125;
const K_STEPS = 32;

/** Packs a landing ratio and a loop phase into a FOUNTAIN point's u; returns the quantised k the shader will fly. */
export function fountainU(k: number, phase: number): { u: number; k: number } {
  const i = Math.max(0, Math.min(K_STEPS - 1, Math.round((k - K_MIN) / K_STEP)));
  return { u: (i + Math.min(0.999, Math.max(0, phase))) / K_STEPS, k: K_MIN + i * K_STEP };
}

// Parabolic water: launch velocity x.xyz from t.xyz, gravity 6; lands k times the fall-back time later, so jets can
// fall into a lower basin. Small arcs cycle faster than tall ones; past the apex the stream breaks into drifting droplets.
export const fountain = /* glsl */ `
vec3 modeFountain(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float q = u * ${K_STEPS}.0;
  float sEnd = max((${K_MIN} + floor(q) * ${K_STEP}) * max(x.y, 0.02) / 3.0, 0.01);
  float ph = fract(fract(q) + uTime / clamp(5.5 * sEnd, 0.8, 4.0));
  // Pinned: the spring sim can't follow a sub-second loop and smears it into a ring. pow() = denser at the source.
  gSnap = 1.0;
  float s = pow(ph, 1.35) * sEnd;
  vec3 p = t.xyz + x.xyz * s - vec3(0.0, 3.0 * s * s, 0.0);
  float fall = smoothstep(0.4, 1.0, ph);
  vec3 j = vec3(hash1(id * 2.3), hash1(id * 4.1), hash1(id * 6.7)) - 0.5;
  p += j * fall * (0.05 * length(x.xyz) * sEnd + 0.002);
  bright *= edge(ph, 0.04, 0.92) * (1.0 - 0.35 * fall * (0.5 + 0.5 * sin(uTime * 9.0 + id)));
  return p;
}`;
