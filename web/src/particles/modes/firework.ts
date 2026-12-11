// A burst loops every 7 s from its phase u: the shell climbs from t.xyz + x.xyz to t.xyz, then each star flies
// out along x.xyz (velocity) with drag and droop. hue * 5 picks the colour; its fraction the role (peony, willow, trail).
// Points rest unseen at the burst centre between shows (gFade), so the springs throw them out from there.
// Shows are occasional: only cycles that start in the first FW_SHOW s of every FW_EVERY s fire.
export const firework = /* glsl */ `
const vec3 FW_TONES[5] = vec3[5](vec3(1.0, 0.78, 0.35), vec3(1.0, 0.97, 0.9), vec3(1.0, 0.25, 0.18), vec3(0.6, 0.45, 1.0), vec3(0.35, 1.0, 0.5));
const float FW_EVERY = 45.0;
const float FW_SHOW = 15.0;
vec3 modeFirework(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  float period = 7.0;
  float ph = fract(u + uTime / period) * period;
  float on = step(mod(uTime - ph, FW_EVERY), FW_SHOW);
  float rise = 1.1;
  float kind = fract(hue * 5.0);
  gTint = vec4(FW_TONES[int(min(4.0, floor(hue * 5.0)))], 1.0);
  if (kind > 0.6) {
    float r = clamp(ph / rise - 0.3 * hash1(id * 1.3), 0.0, 1.0);
    gFade = on * step(ph, rise) * (1.0 - r * 0.5);
    gTint = vec4(1.0, 0.85, 0.6, 1.0);
    // Once spent, wait unseen at the launch spot so the springs never show a shell sinking back down.
    return ph > rise ? t.xyz + x.xyz : mix(t.xyz + x.xyz, t.xyz, r);
  }
  bool willow = kind > 0.3;
  float s = max(0.0, ph - rise);
  float life = willow ? 4.6 : 2.8;
  float drag = willow ? 1.6 : 2.4;
  vec3 p = t.xyz + x.xyz * (1.0 - exp(-drag * s)) / drag - vec3(0.0, (willow ? 0.09 : 0.05) * s * s, 0.0);
  float f = step(rise, ph) * (1.0 - smoothstep(life * 0.45, life, s));
  // Stars twinkle as they burn, then crackle out.
  float flick = hash1(id * 3.7 + floor(uTime * 18.0));
  float spark = s > life * 0.55 ? step(0.45, flick) : 0.55 + 0.45 * step(0.3, flick);
  gFade = on * f * spark;
  bright = max(bright, 0.9);
  return p;
}`;
