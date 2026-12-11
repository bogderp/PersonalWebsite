// A burst loops every 9 s from its phase u: the shell climbs a straight line from the barge (t.xz, deck height
// t.y + x.y) to its apex, then each star flies out from x.xyz (a velocity) with drag and droop. hue's fraction
// marks shells (> 0.6) from stars. Every cycle re-rolls type, colours, size and lean. gSnap pins points to
// their target, because the springs would lag and curve a fast ascent.
export const firework = /* glsl */ `
const vec3 FW_TONES[6] = vec3[6](vec3(1.0, 0.78, 0.35), vec3(1.0, 0.97, 0.9), vec3(1.0, 0.25, 0.18), vec3(0.6, 0.45, 1.0), vec3(0.35, 1.0, 0.5), vec3(0.3, 0.75, 1.0));
const vec3 FW_GOLD = vec3(1.0, 0.72, 0.3);
// Apex lean and height jitter, in formation units (a shell rises in a straight, constant-lean line).
const float FW_LEAN = 0.07;
vec3 fwDir(float s) {
  float z = hash1(s) * 2.0 - 1.0;
  float a = hash1(s + 0.37) * 6.2831853;
  return vec3(cos(a) * sqrt(1.0 - z * z), z, sin(a) * sqrt(1.0 - z * z));
}
vec3 modeFirework(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float period = 9.0;
  float cyc = u + uTime / period;
  float ph = fract(cyc) * period;
  float c = floor(cyc) * 7.31 + floor(u * 6.0) * 1.73;
  float type = hash1(c + 0.11);
  float size = 0.6 + 0.7 * hash1(c + 0.53);
  vec3 spot = t.xyz + vec3(hash1(c + 0.61) - 0.5, (hash1(c + 0.71) - 0.5) * 2.5, hash1(c + 0.83) - 0.5) * vec3(FW_LEAN * 2.0, 0.1, FW_LEAN * 2.0);
  vec3 tone = FW_TONES[int(floor(hash1(c + 0.23) * 5.99))];
  vec3 tone2 = FW_TONES[int(floor(hash1(c + 0.37) * 5.99))];
  float rise = 2.3 + 1.0 * hash1(c + 0.91);
  gSnap = 1.0;
  if (fract(hue * 5.0) > 0.6) {
    // Each shell point trails the head by a little, giving the spark a short dim tail.
    float tail = hash1(id * 1.3);
    float r = clamp(ph / rise - 0.1 * tail, 0.0, 1.0);
    vec3 launch = vec3(t.x, t.y + x.y, t.z);
    gFade = step(ph, rise + 0.1) * (1.0 - r * 0.55) * (1.0 - 0.75 * tail) * smoothstep(0.0, 0.04, ph);
    gTint = vec4(1.0, 0.85, 0.6, 1.0);
    bright *= 0.7;
    // Constant deceleration to a stop at the apex; spent shells wait unseen on the barge.
    return ph > rise + 0.1 ? launch : mix(launch, spot, r * (2.0 - r));
  }
  float sp = length(x.xyz);
  vec3 n = x.xyz / max(sp, 1e-5);
  float hs = hash1(id * 2.9);
  vec3 v = n * sp * size;
  float life = 2.8, drag = 2.4, droop = 0.05, strobe = 0.0;
  vec3 col = hash1(c + 0.43) > 0.5 && hs > 0.5 ? tone2 : tone;
  if (type < 0.18) {
    // Ring: every star in one tilted plane.
    vec3 a = fwDir(c + 0.15);
    v = normalize(n - a * dot(n, a) + 1e-4) * sp * size;
  } else if (type < 0.36) {
    // Palm: a few thick gold arms, stars strung out along each.
    float arm = floor(hs * 7.0);
    vec3 d = fwDir(c + arm * 0.29 + 0.5);
    d.y = abs(d.y) * 0.8 + 0.2;
    v = normalize(d + n * 0.08) * sp * size * (0.35 + 0.65 * hash1(id * 5.1));
    life = 3.4; drag = 2.0; droop = 0.08;
    col = FW_GOLD;
  } else if (type < 0.54) {
    // Willow: slow gold stars that hang and drip.
    v *= 0.55;
    life = 4.6; drag = 1.6; droop = 0.1;
    col = FW_GOLD * 0.9;
  } else if (type < 0.7) {
    // Strobe: silver stars blinking on and off.
    strobe = 1.0;
    col = FW_TONES[1];
  } else if (type < 0.84) {
    // Double break: an inner core in the second colour inside the outer shell.
    if (hs < 0.4) { v *= 0.5; col = tone2; } else col = tone;
  }
  float s = max(0.0, ph - rise);
  vec3 p = spot + v * (1.0 - exp(-drag * s)) / drag - vec3(0.0, droop * s * s, 0.0);
  float f = step(rise, ph) * (1.0 - smoothstep(life * 0.45, life, s));
  float flick = hash1(id * 3.7 + floor(uTime * 18.0));
  float blink = step(0.5, fract(uTime * 9.0 + hs));
  float spark = s > life * 0.55 ? step(0.45, flick) : mix(0.6 + 0.4 * step(0.3, flick), blink, strobe);
  gTint = vec4(col, 1.0);
  gFade = f * spark;
  // The break flashes, then the stars settle.
  bright = max(bright, 0.9 + 0.6 * exp(-s * 8.0));
  return p;
}`;
