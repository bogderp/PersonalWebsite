import { FW_SLOTS, FW_TRAIL, paletteGlsl } from "../fireworks";

// Navy Pier show: each point is one sample of one star (rank in hue, slot and trail sample in u, direction x R
// in x.xyz) of whatever shell fireworks.ts has live on its slot; uFw packs four vec4 per slot (see packSlots).
// Positions are exact functions of the shell's age, so gSnap pins them instead of springing.
export const firework = /* glsl */ `
uniform vec4 uFw[${FW_SLOTS * 4}];
${paletteGlsl()}
vec3 fwDir(float s) {
  float z = hash1(s) * 2.0 - 1.0;
  float a = hash1(s + 0.37) * TAU;
  return vec3(cos(a) * sqrt(1.0 - z * z), z, sin(a) * sqrt(1.0 - z * z));
}
// Drag k and gravity g together: stars slow, then sink at the terminal g / k (willows hang, peonies hold).
vec3 fwPath(vec3 v, float k, float g, float s) {
  float e = (1.0 - exp(-k * s)) / k;
  return v * e - vec3(0.0, g / k * (s - e), 0.0);
}
vec3 fwVel(vec3 v, float k, float g, float s) {
  float x = exp(-k * s);
  return v * x - vec3(0.0, g / k * (1.0 - x), 0.0);
}
// A star's offset from the break at time s; crossettes split in four at ts.
vec3 fwStar(int kind, vec3 v, vec3 side, float k, float g, float s, float ts) {
  if (kind != 5 || s < ts) return fwPath(v, k, g, s);
  return fwPath(v, k, g, ts) + fwPath(fwVel(v, k, g, ts) + side, k * 1.2, g, s - ts);
}
// Light ground inks rather than glows: deepen the tones and turn silver to slate so it still reads.
vec3 fwInk(vec3 c) {
  vec3 d = pow(c, vec3(1.7)) * 0.8;
  return mix(d, vec3(0.32, 0.38, 0.5), smoothstep(0.75, 0.9, min(min(c.r, c.g), c.b)));
}
vec3 modeFirework(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  gSnap = 1.0;
  gGlow = 0.8;
  float su = u * ${FW_SLOTS}.0;
  int slot = int(su);
  float j = floor(fract(su) * ${FW_TRAIL}.0);
  float rank = hue;
  vec4 A = uFw[slot * 4], B = uFw[slot * 4 + 1], C = uFw[slot * 4 + 2], D = uFw[slot * 4 + 3];
  gFade = 0.0;
  if (A.y < 0.5) return t.xyz;
  int kind = int(A.y + 0.5) - 1;
  float R = length(x.xyz);
  vec3 n = x.xyz / max(R, 1e-6);
  float age = A.x, seed = A.z, rise = B.x, trail = B.w;
  float k = C.y, g = C.z * R, life = C.w;
  int flags = int(D.w + 0.5);
  vec3 apex = t.xyz + vec3(B.y, A.w, B.z) * R;
  float fl = hash1(id * 3.7 + floor(uTime * 24.0));
  if (age < rise) {
    // Comet: a tenth of the stars carry the rising head and its sparkling tail; the rest wait unseen.
    if (rank > 0.1) return t.xyz;
    float q = (rank * 10.0 + j) / ${FW_TRAIL}.0;
    float lag = q * q * 0.8;
    float tau = age - lag;
    if (tau < 0.0) return t.xyz;
    float r = 1.0 - tau / rise;
    vec3 p = mix(t.xyz, apex, 1.0 - r * r);
    vec3 jit = (vec3(hash1(id * 1.1), hash1(id * 2.3), hash1(id * 4.7)) - 0.5) * 0.04 * R * lag;
    p += jit - vec3(0.0, 0.25 * R * lag * lag, 0.0);
    gFade = 1.0;
    gTint = vec4(mix(vec3(1.0, 0.92, 0.75), FW_PAL[0], q), 1.0);
    bright = q < 0.04 ? 1.3 : 0.55 * (1.0 - q) * (0.5 + 0.5 * step(0.35, fl));
    return p;
  }
  float s = age - rise;
  // Rings, strobes and crackles spend every sample on its own star: dense points, no tails.
  bool solo = kind == 6 || kind == 7 || kind == 8;
  if (solo) {
    n = normalize(n + (vec3(hash1(id * 1.37), hash1(id * 2.71), hash1(id * 3.91)) - 0.5) * 0.5);
    j = 0.0;
  }
  float key = solo ? id * 0.0137 : rank;
  float sh = hash1(key * 917.0 + seed * 31.0);
  float sh2 = hash1(key * 413.0 + seed * 17.0);
  vec3 head = FW_PAL[int(D.x + 0.5)], tail = FW_PAL[int(D.y + 0.5)];
  float speed = C.x * R * (0.93 + 0.14 * sh);
  vec3 v = n * speed;
  vec3 side = vec3(0.0);
  float ts = 99.0;
  if (D.z > 0.5 && rank < 0.22 && (kind == 0 || kind == 1 || kind == 6)) {
    // Pistil: a slow inner core in the contrasting colour.
    v *= 0.42;
    head = tail = FW_PAL[int(D.z - 0.5)];
  } else if (kind == 6) {
    // Ring: every star in one tilted plane.
    vec3 a = fwDir(seed * 7.3);
    v = normalize(n - a * dot(n, a) + 1e-4) * speed;
  } else if (kind == 4) {
    // Palm: a few thick arms, stars strung out along each, leaning upward.
    float arms = 6.0 + floor(seed * 3.0);
    float arm = floor(rank * arms);
    vec3 d = fwDir(seed * 5.1 + arm * 1.37);
    d = normalize(vec3(d.x, abs(d.y) * 0.6 + 0.35, d.z));
    v = (d * (0.4 + 0.6 * fract(rank * arms)) + n * 0.05) * C.x * R;
  } else if (kind == 5) {
    // Crossette: twelve parents, each splitting in four along a cross square to its path.
    float par = floor(rank * 12.0);
    vec3 d = fwDir(seed * 3.3 + par * 2.71);
    v = d * C.x * R;
    vec3 e1 = normalize(cross(d, vec3(0.0, 1.0, 0.0)) + 1e-4);
    vec3 e2 = cross(d, e1);
    float ang = floor(fract(rank * 12.0) * 4.0) * 1.5708 + par;
    side = (cos(ang) * e1 + sin(ang) * e2) * 0.55 * C.x * R + n * 0.04 * R;
    ts = 0.5 + 0.15 * hash1(par + seed);
  }
  // Stars burn out at their own time, so the shell dissolves to scattered points.
  float die = life * (0.72 + 0.28 * sh2);
  float lag = pow(j / ${FW_TRAIL - 1}.0, 1.4) * trail * (0.85 + 0.3 * hash1(id * 5.9));
  float tau = s - lag;
  if (tau < 0.0 || tau > die) return t.xyz;
  vec3 p = apex + fwStar(kind, v, side, k, g, tau, ts);
  // Trail sparks are shed where the star was, then sink and scatter as they cool.
  p -= vec3(0.0, 0.18 * R * lag * lag, 0.0);
  if ((flags & 8) != 0 && j > 0.5) p += (vec3(hash1(id * 1.3), hash1(id * 2.9), hash1(id * 6.1)) - 0.5) * 0.05 * R * lag;
  float cool = smoothstep(die * 0.5, die, tau);
  vec3 col = (flags & 4) != 0 && tau > life * 0.4 ? FW_PAL[(int(D.x + 0.5) + 3) % 8] : head;
  col = j > 0.5 ? tail : mix(col, vec3(1.0), 0.3);
  // White-hot at the break, the star's colour through its life, a dim ember at the end.
  col = mix(col, vec3(1.0, 0.97, 0.9), exp(-tau * 9.0) * 0.8);
  col = mix(col, vec3(1.0, 0.42, 0.14), cool * 0.6);
  float b;
  if (j < 0.5) {
    b = (solo ? 0.95 : 1.25) * (1.0 + 0.9 * exp(-tau * 7.0)) * (1.0 - 0.6 * cool) * (0.8 + 0.4 * sh);
    if (cool > 0.3 && (flags & 1) == 0) b *= 0.55 + 0.45 * step(0.3, fl);
    if ((flags & 1) != 0 && s > 0.45) {
      // Strobe: a hard flash then a long dark, each star on its own rate and phase, all from uTime (no frame noise).
      float on = 0.035 + 0.03 * hash1(id * 7.1 + seed);
      float per = on + 0.1 + 0.15 * hash1(id * 3.3 + seed * 5.0);
      float lit = step(fract(uTime / per + hash1(id * 5.7 + seed * 2.0)), on / per);
      b = 2.4 * lit * (1.0 - 0.6 * cool) * smoothstep(0.45, 0.6, s);
      col = mix(col, vec3(1.0), 0.75);
    }
  } else {
    float f = 1.0 - j / ${FW_TRAIL}.0;
    b = 0.95 * f * (1.0 - 0.7 * cool) * ((flags & 8) != 0 ? step(0.45, fl) * 1.4 : 0.7 + 0.3 * fl);
    if ((flags & 1) != 0) b *= 0.4;
  }
  if ((flags & 2) != 0) {
    // Crackle: past its pop time a star bursts into a few flickering pips, then is gone.
    float tp = die * (0.5 + 0.2 * sh);
    if (s > tp) {
      float e = s - tp;
      if (e > 0.4) return t.xyz;
      p = apex + fwStar(kind, v, side, k, g, tp, ts) + fwDir(id * 1.91) * 0.07 * R * sqrt(e / 0.4);
      col = vec3(1.0, 0.95, 0.85);
      b = 1.5 * step(0.45, fl);
    }
  }
  if (uLight > 0.5) col = fwInk(col);
  gTint = vec4(col, 1.0);
  gFade = 1.0;
  bright = b;
  return p;
}`;
