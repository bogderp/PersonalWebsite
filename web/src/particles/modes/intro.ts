// Page-load intros (intro.ts names them). Every path is a function of uIntro that returns exactly p
// at 1, so each lands on the swarm's final frame; non-swarm paths are exact (no springs) until the point lands.
export const intro = /* glsl */ `
uniform int uIntroKind;
uniform float uIntroSide;
uniform float uLight;
float gIntroVis, gIntroStill;
// 1 once this point has landed: it leaves its exact path for the springs, so it flows while the rest arrive.
float gIntroDone;
// Skyline y and its building's top (0..1 of the skyline height), set by target() for the draw intro.
float gSkyY, gSkyTop;
vec4 gIntroTint;

// Integer hash: a sin-hash of large ids bands into visible spokes when two of them place a point in a disc.
float uhash(float id, uint k) {
  uint x = uint(id) * 747796405u + k * 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return float((x >> 22u) ^ x) / 4294967295.0;
}
float introWin(float d, float len) { return clamp((uIntro - d) / len, 0.0, 1.0); }
float easeOut3(float e) { float a = 1.0 - e; return 1.0 - a * a * a; }
float backOut(float e) { float a = e - 1.0; return 1.0 + 2.7 * a * a * a + 1.7 * a * a; }
vec2 inEll(vec2 c, vec2 r, float u1, float u2) { float a = TAU * u2; return c + r * sqrt(u1) * vec2(cos(a), sin(a)); }
vec2 onSeg(vec2 a, vec2 b, float w, float u1, float u2) {
  vec2 d = b - a;
  return mix(a, b, u1) + normalize(vec2(-d.y, d.x) + 1e-5) * (u2 - 0.5) * w;
}
vec2 onArc(vec2 c, float r, float a0, float a1, float w, float u1, float u2) {
  float a = mix(a0, a1, u1);
  return c + (r + (u2 - 0.5) * w) * vec2(cos(a), sin(a));
}
vec4 introCol(vec3 c) { return vec4(c * 0.92, 0.92); }

// One reindeer, facing +x, body length 1; ph drives the gallop.
vec2 reindeer(float s, float u1, float u2, float ph, bool lead, out vec4 col, out float glow) {
  col = introCol(vec3(0.66, 0.43, 0.25));
  glow = 0.0;
  if (s < 0.3) return inEll(vec2(0.0, 0.0), vec2(0.5, 0.18), u1, u2);
  if (s < 0.38) return onSeg(vec2(0.34, 0.06), vec2(0.55, 0.36), 0.17, u1, u2);
  if (s < 0.46) return inEll(vec2(0.66, 0.4), vec2(0.15, 0.08), u1, u2);
  if (s < 0.49) return inEll(vec2(0.8, 0.36), vec2(0.07, 0.045), u1, u2);
  if (s < 0.5) return onSeg(vec2(0.58, 0.47), vec2(0.48, 0.53), 0.05, u1, u2);
  if (s < 0.52) return inEll(vec2(-0.52, 0.1), vec2(0.07, 0.04), u1, u2);
  if (s < 0.68) {
    // Antlers: a swept-back beam with three tines; the far one sits a little behind.
    col = introCol(vec3(0.9, 0.78, 0.55));
    float k = floor(fract(s * 37.0) * 10.0);
    vec2 o = k >= 5.0 ? vec2(0.08, -0.01) : vec2(0.0);
    k = mod(k, 5.0);
    vec2 p;
    if (k < 1.0) p = onSeg(vec2(0.6, 0.46), vec2(0.52, 0.72), 0.05, u1, u2);
    else if (k < 2.0) p = onSeg(vec2(0.52, 0.72), vec2(0.36, 0.9), 0.05, u1, u2);
    else if (k < 3.0) p = onSeg(vec2(0.55, 0.62), vec2(0.68, 0.8), 0.045, u1, u2);
    else if (k < 4.0) p = onSeg(vec2(0.47, 0.78), vec2(0.54, 0.97), 0.045, u1, u2);
    else p = onSeg(vec2(0.42, 0.84), vec2(0.28, 0.82), 0.045, u1, u2);
    return p + o;
  }
  if (lead && s < 0.72) {
    col = vec4(1.0, 0.08, 0.06, 1.0);
    glow = 1.6;
    return inEll(vec2(0.88, 0.35), vec2(0.055, 0.055), u1, u2);
  }
  // Legs in a flying gallop: fronts reach forward, hinds kick back, knees fold on the beat.
  float k = floor(fract(s * 53.0) * 4.0);
  bool front = k < 2.0;
  float lp = ph + k * 0.7;
  vec2 hip = vec2(front ? 0.33 : -0.33, -0.08);
  float a = front ? 0.85 + 0.45 * sin(lp) : -0.95 + 0.45 * sin(lp + PI);
  float fold = 0.6 + 0.6 * sin(lp + 1.2);
  vec2 knee = hip + 0.27 * vec2(sin(a), -cos(a));
  float b = front ? a - fold - 0.6 : a + fold * 0.5;
  vec2 foot = knee + 0.25 * vec2(sin(b), -cos(b));
  return u1 < 0.5 ? onSeg(hip, knee, 0.09, u1 * 2.0, u2) : onSeg(knee, foot, 0.065, u1 * 2.0 - 1.0, u2);
}

// The sleigh with Santa and his sack, facing +x, length 1.
vec2 sleigh(float s, float u1, float u2, out vec4 col, out float glow) {
  vec3 white = uLight > 0.5 ? vec3(0.62, 0.66, 0.72) : vec3(1.0);
  vec3 suit = vec3(1.0, 0.3, 0.24);
  vec3 gold = vec3(0.98, 0.76, 0.22);
  glow = 0.0;
  col = introCol(vec3(0.85, 0.1, 0.14));
  if (s < 0.3) {
    float x = mix(-0.46, 0.34, u1);
    float top = x < -0.3 ? 0.3 : 0.08 + 0.2 * smoothstep(0.12, 0.34, x);
    return vec2(x, mix(-0.17, top, u2));
  }
  col = introCol(gold);
  glow = 0.4;
  if (s < 0.33) return onArc(vec2(0.34, 0.36), 0.08, -1.6, 2.8, 0.035, u1, u2);
  if (s < 0.36) return onSeg(vec2(-0.46, 0.31), vec2(-0.3, 0.31), 0.035, u1, u2);
  if (s < 0.4) return onSeg(vec2(-0.5, -0.31), vec2(0.4, -0.31), 0.04, u1, u2);
  if (s < 0.43) return onArc(vec2(0.4, -0.19), 0.12, -1.57, 2.2, 0.04, u1, u2);
  if (s < 0.45) return onSeg(vec2(-0.3, -0.31), vec2(-0.3, -0.17), 0.035, u1, u2);
  if (s < 0.47) return onSeg(vec2(0.18, -0.31), vec2(0.18, -0.17), 0.035, u1, u2);
  glow = 0.0;
  col = introCol(suit);
  if (s < 0.6) return inEll(vec2(-0.06, 0.27), vec2(0.15, 0.16), u1, u2);
  if (s < 0.64) return onSeg(vec2(0.02, 0.34), vec2(0.22, 0.28), 0.07, u1, u2);
  if (s < 0.69) {
    // Hat: a drooping cone, sampled as a triangle.
    float a = sqrt(u1);
    return mix(vec2(-0.21, 0.78), mix(vec2(-0.11, 0.57), vec2(0.07, 0.57), u2), a);
  }
  col = introCol(white);
  if (s < 0.72) return inEll(vec2(-0.01, 0.5), vec2(0.075, 0.07), u1, u2);
  if (s < 0.76) return inEll(vec2(0.03, 0.43), vec2(0.07, 0.08), u1, u2);
  if (s < 0.78) return onSeg(vec2(-0.12, 0.57), vec2(0.08, 0.57), 0.04, u1, u2);
  if (s < 0.795) return inEll(vec2(-0.22, 0.78), vec2(0.035, 0.035), u1, u2);
  col = introCol(vec3(0.8, 0.58, 0.28));
  if (s < 0.97) return inEll(vec2(-0.33, 0.46), vec2(0.15, 0.16), u1, u2);
  return onSeg(vec2(-0.33, 0.61), vec2(-0.3, 0.69), 0.06, u1, u2);
}

const float SANTA_FIG = 0.07;
const float SANTA_FLY = 0.66;

// The team's length and flight line: in from one top corner, out low on the other side.
// Portrait windows fly it below the hero copy, which fills a phone's top third.
float santaLen() { return clamp(1.2 * uField.y, 0.75 * uField.x, 1.6 * uField.x); }
float santaY() { return mix(0.12, 0.84, smoothstep(0.6, 1.2, uField.x / uField.y)) * uField.y - 0.26 * santaLen(); }
vec2 santaFrom() { return vec2(uIntroSide * (uField.x + 1.02 * santaLen()), santaY()); }
vec2 santaTo() { return vec2(-uIntroSide * (uField.x + 0.3 * santaLen()), santaY() - 0.3 * uField.y); }
vec2 santaAt(vec2 l, float q) {
  float L = santaLen();
  vec2 a = mix(santaFrom(), santaTo(), q) + vec2(0.0, 0.015 * L * sin(uTime * 5.0));
  vec2 f = normalize(santaTo() - santaFrom());
  vec2 up = f.x > 0.0 ? vec2(-f.y, f.x) : vec2(f.y, -f.x);
  return a + (f * l.x + up * l.y) * L;
}

vec3 introSanta(vec3 p, float id, float h, inout float bright) {
  float u1 = uhash(id, 1u), u2 = uhash(id, 2u), s = uhash(id, 3u);
  float q = uIntro / SANTA_FLY;
  if (uhash(id, 4u) < SANTA_FIG) {
    gIntroStill = 1.0;
    if (q >= 1.0) {
      // The team has left the window; its points reappear in place, fading in.
      gIntroVis = smoothstep(0.82, 1.0, uIntro);
      gIntroDone = 1.0;
      return p;
    }
    vec4 col;
    float glow;
    vec2 l;
    if (s < 0.4) l = sleigh(s / 0.4, u1, u2, col, glow) * 0.3;
    else if (s < 0.44) {
      // Reins from Santa's hand to the lead reindeer, sagging a little.
      col = introCol(vec3(0.98, 0.76, 0.22));
      glow = 0.5;
      l = mix(vec2(0.066, 0.09), vec2(0.86, 0.1), u1) + vec2(0.0, -0.025 * sin(PI * u1) + (u2 - 0.5) * 0.006);
    } else {
      float r = (s - 0.44) / 0.56 * 4.0;
      float k = floor(r);
      float ph = uTime * 12.0 + k * 1.9;
      l = reindeer(fract(r), u1, u2, ph, k > 2.5, col, glow) * 0.105 + vec2(0.3 + 0.17 * k, 0.07 + 0.012 * sin(ph));
    }
    gIntroTint = col;
    // Light ground inks at low opacity; the team needs more weight there to read.
    bright = (uLight > 0.5 ? 1.3 : 0.55) + glow;
    return vec3(santaAt(l, q), 0.4 + (u2 - 0.5) * 0.04);
  }
  // Payload: dropped from the sack as it passes over the point's spot on screen, then falls into place.
  float sx = p.x * uField.z / (uField.z - p.z);
  vec2 f0 = santaFrom(), f1 = santaTo();
  float sack = -0.1 * santaLen() * sign(f1.x - f0.x);
  float qd = clamp((sx - f0.x - sack) / (f1.x - f0.x) + (h - 0.5) * 0.05, 0.0, 0.9);
  float ud = qd * SANTA_FLY;
  float e = introWin(ud, 0.2 + 0.08 * uhash(id, 5u));
  gIntroDone = step(1.0, e);
  vec2 d = santaAt(vec2(-0.1, 0.17) + (vec2(u1, u2) - 0.5) * vec2(0.16, 0.06), qd);
  // Fresh drops stay unseen a moment: a quarter-million points leaving one sack would read as a white bar.
  gIntroVis = step(ud, uIntro) * smoothstep(0.1, 0.45, e);
  float g = e * e * (3.0 - 2.0 * e);
  vec3 pos = mix(vec3(d, 0.3), p, g);
  // Forward carry from the sled, plus a quick early fan-out so drops don't pile up behind the sack.
  float fan = sqrt(e) * (1.0 - e) * santaLen();
  pos.xy += vec2(sign(f1.x - f0.x) * 0.22 * e * (1.0 - e) * santaLen() + (u1 - 0.5) * 0.6 * fan, (uhash(id, 8u) - 0.5) * 0.3 * fan);
  // Glitter on the way down: festive tones and a twinkle that settle into the formation's own.
  float tw = pow(hash1(floor(uTime * 14.0) + id * 0.37), 6.0);
  bright += (1.0 - e) * 2.4 * tw;
  float c = floor(u2 * 3.0);
  // Green muddies to brown where light-ground ink piles up behind the sack.
  vec3 alt = uLight > 0.5 ? vec3(0.95, 0.45, 0.2) : vec3(0.2, 0.85, 0.35);
  gIntroTint = introCol(c < 1.0 ? vec3(1.0, 0.2, 0.18) : c < 2.0 ? alt : vec3(1.0, 0.8, 0.25)) * (1.0 - e) * 0.85;
  return pos;
}

// Final target p for this point; returns where it should be at uIntro, with visibility and tint in globals.
vec3 introAt(vec3 p, float id, float h, float sky, float dust, float ord, inout float bright) {
  gIntroVis = 1.0;
  gIntroStill = 0.0;
  gIntroTint = vec4(0.0);
  gIntroDone = 1.0;
  if (uIntro >= 1.0) return p;
  gIntroDone = 0.0;
  if (uIntroKind == 7) return introSanta(p, id, h, bright);
  float r1 = uhash(id, 6u);
  if (dust > 0.5 && uIntroKind != 2) {
    gIntroVis = smoothstep(0.35, 1.0, uIntro);
    gIntroDone = step(0.35, uIntro);
    return p;
  }
  vec2 sn = screenN(p);
  if (uIntroKind == 0) {
    // Swarm (owner): in fast from the window's edge in line with the spot, in full colour; still (no speed tint).
    gIntroStill = 1.0;
    float w = introWin(h * 0.3, 0.5);
    gIntroDone = step(1.0, w);
    float e = easeOut3(w);
    float a = TAU * uhash(id, 11u);
    vec2 d = length(sn) > 0.05 ? normalize(sn) : vec2(cos(a), sin(a));
    vec2 n = vec2(-d.y, d.x);
    // Just past the border along d, spread along the edge so the entries don't read as spokes.
    vec2 e0 = d / max(abs(d.x), abs(d.y)) * (1.06 + 0.25 * uhash(id, 12u)) + n * (uhash(id, 13u) - 0.5) * 0.5;
    float g = (uField.z - p.z) / uField.z;
    vec3 from = vec3(e0 * uField.xy * g, p.z);
    // A sideways bow so the paths read as a swarm, gone on arrival.
    vec2 bow = n * (uhash(id, 14u) - 0.5) * 0.35 * uField.y * sin(PI * e);
    return mix(from, p, e) + vec3(bow, 0.0);
  }
  if (uIntroKind == 1) {
    // Spiral: a spinning two-armed galaxy at the window's centre unwinds, each point sliding along
    // its own polar path (plus one extra turn) out to its spot.
    float e = easeOut3(introWin(h * 0.3, 0.62));
    gIntroDone = step(1.0, e);
    float a = 1.0 - e;
    float spin = -uIntroSide;
    float r0 = uField.y * (0.06 + 0.85 * r1);
    float th0 = floor(uhash(id, 9u) * 2.0) * PI + r1 * 6.0 + (uhash(id, 10u) - 0.5) * 1.3 + spin * uTime * 1.4;
    float dth = atan(p.y, p.x) - th0;
    dth -= TAU * floor(dth / TAU + 0.5) - spin * TAU;
    float th = th0 + dth * e;
    bright += 0.25 * a;
    return vec3(mix(r0, length(p.xy), e) * vec2(cos(th), sin(th)), p.z * e);
  }
  if (uIntroKind == 2) {
    // Rain (owner: the bounce read as noise): slanted streaks fall under gravity and stop dead with a splash of light.
    // A screen column falls together, its points stacked a little above one another, so each reads as one streak.
    float col = floor((sn.x * 0.5 + 0.5) * 120.0);
    float t0 = hash1(col * 7.13 + 0.3) * 0.5 + h * 0.06;
    float w = introWin(t0, 0.3);
    gIntroStill = 1.0;
    gIntroDone = step(1.0, w);
    float e = w * w;
    float top = -floorAt(p.z) * (1.05 + 0.2 * r1);
    float y = mix(top, p.y, e);
    float since = uIntro - t0 - 0.3;
    bright += step(0.0, since) * 2.4 * exp(-since / 0.04) + 0.3 * step(1e-4, w) * (1.0 - w);
    gIntroVis = step(1e-4, w);
    return vec3(p.x - uIntroSide * 0.22 * (y - p.y), y, p.z);
  }
  if (uIntroKind == 8) {
    // Wipe (owner): straight in from the entry edge on each dot's own row, near side first, so a clean front crosses.
    gIntroStill = 1.0;
    float near = 1.0 - (uIntroSide * sn.x * 0.5 + 0.5);
    float land = 0.3 + near * 0.6 + h * 0.03;
    float w = introWin(land - 0.3, 0.3);
    gIntroDone = step(1.0, w);
    float x0 = uIntroSide * uField.x * (1.05 + 0.3 * r1) * (uField.z - p.z) / uField.z;
    float since = uIntro - land;
    bright += step(0.0, since) * 1.2 * exp(-since / 0.05);
    gIntroVis = step(1e-4, w);
    return vec3(mix(x0, p.x, easeOut3(w)), p.y, p.z);
  }
  if (uIntroKind == 9) {
    // Blinds (owner): horizontal slats slide in from alternate sides, top to bottom, each one a straight line.
    gIntroStill = 1.0;
    float k = floor(clamp(0.5 - sn.y * 0.5, 0.0, 0.999) * 14.0);
    float sd = mod(k, 2.0) < 0.5 ? uIntroSide : -uIntroSide;
    float far = sd * sn.x * 0.5 + 0.5;
    float w = introWin(k / 14.0 * 0.5 + (1.0 - far) * 0.06 + h * 0.02, 0.4);
    gIntroDone = step(1.0, w);
    float x0 = sd * uField.x * (1.05 + 0.1 * r1) * (uField.z - p.z) / uField.z;
    gIntroVis = step(1e-4, w);
    return vec3(mix(x0, p.x, easeOut3(w)), p.y, p.z);
  }
  if (uIntroKind == 10) {
    // Resolve (spike): dots start on a coarse lattice that refines in steps, a diagonal front ahead.
    gIntroStill = 1.0;
    float t = clamp((uIntro - 0.3 * (uIntroSide * sn.x * 0.5 + 0.5)) / 0.7, 0.0, 1.0);
    float q = ceil((1.0 - t) * 5.0) / 5.0;
    gIntroDone = step(q, 0.0);
    gIntroVis = smoothstep(0.0, 0.15, uIntro);
    if (q <= 0.0) return p;
    float g = (uField.z - p.z) / uField.z, cell = q * 0.16 * uField.y;
    vec2 c = (floor(p.xy / g / cell) + 0.5) * cell + (vec2(r1, uhash(id, 15u)) - 0.5) * cell * 0.3;
    bright += 0.4 * q;
    return vec3(c * g, p.z);
  }
  if (uIntroKind == 11) {
    // Reels (spike): screen columns roll down from above and stop one after another, no bounce.
    gIntroStill = 1.0;
    float rc = floor(clamp(uIntroSide * sn.x * 0.5 + 0.5, 0.0, 0.999) * 18.0);
    float w = clamp(uIntro / (0.4 + 0.55 * (17.0 - rc) / 17.0), 0.0, 1.0);
    gIntroDone = step(1.0, w);
    float g = (uField.z - p.z) / uField.z;
    return p + vec3(0.0, (1.0 - easeOut3(w)) * 2.3 * uField.y * g, 0.0);
  }
  if (uIntroKind == 6) {
    // Draw (owner): skyline chunks drawn bottom-up a few at a time in shuffled order, the name letter by letter meanwhile.
    if (sky > 0.5) {
      // Chunks start over the first 40% and each takes 14%, a few drawing at once.
      float w = introWin((ord - 1.0) * 0.4, 0.14);
      float e = w * 1.04;
      gIntroDone = step(1.0, w);
      float y = gSkyY / max(gSkyTop, 1e-3);
      // Unstarted buildings stay hidden: at e = 0 their base row would pass step(y, e).
      float on = step(1e-4, e) * step(y, e);
      gIntroVis = on;
      bright += 2.2 * exp(-pow((e - y) / 0.05, 2.0)) * on * step(e, 1.0);
      return p;
    }
    float g = ord >= 1.0 ? ord - 1.0 : sn.x * 0.5 + 0.5;
    // Letters write alongside the skyline chunks (owner), not after them.
    float e = introWin(0.04 + g * 0.5, 0.1);
    gIntroDone = step(1.0, e);
    float on = step(1e-4, e) * step(h, e);
    gIntroVis = on;
    bright += 2.2 * exp(-pow((e - h) / 0.12, 2.0)) * on * (1.0 - e);
    return p;
  }
  // Letters: glyph by glyph (screen-x columns for formations without glyphs), each stamped down from
  // nearer the camera with a flash; the skyline rises from the window's floor meanwhile.
  if (sky > 0.5) {
    float e = easeOut3(introWin(0.15 + (sn.x * 0.5 + 0.5) * 0.35 + h * 0.08, 0.35));
    gIntroDone = step(1.0, e);
    return vec3(p.x, mix(floorAt(p.z) - 0.3 * uField.y, p.y, e), p.z);
  }
  float g = ord >= 1.0 ? ord - 1.0 : floor((sn.x * 0.5 + 0.5) * 8.0) / 8.0;
  // The last glyph lands by ~3/4 of the intro.
  float e = introWin(g * 0.45 + h * 0.04, 0.28);
  gIntroDone = step(1.0, e);
  gIntroVis = smoothstep(0.0, 0.2, e);
  bright += 1.8 * smoothstep(0.55, 0.9, e) * (1.0 - e) * 4.0;
  return mix(p + vec3(0.0, 0.25 * uField.y, 4.0 + 2.0 * r1), p, backOut(e));
}
`;
