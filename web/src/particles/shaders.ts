import { SKY_COPIES } from "./sky-protocol";
import { trioPivotGlsl } from "./formations/trio-layout";
import { fall } from "./modes/fall";
import { heli } from "./modes/heli";
import { firework } from "./modes/firework";
import { bike } from "./modes/bike";
import { car } from "./modes/car";
import { fountain } from "./modes/fountain";
import { intro } from "./modes/intro";
import { pulse } from "./modes/pulse";
import { rotate } from "./modes/rotate";
import { sequence } from "./modes/sequence";
import { signal } from "./modes/signal";
import { skate } from "./modes/skate";
import { spray } from "./modes/spray";
import { train } from "./modes/train";
import { travel } from "./modes/travel";

// Shared target maths: both the GPGPU sim and the static (reduced-motion) renderer call target().
// Mode modules write gTint (rgb premultiplied by its weight in .a) when a point wears a tone off the pair.
const common = /* glsl */ `
#define TAU 6.2831853
#define PI 3.14159265
uniform highp sampler2D uTA, uXA, uTB, uXB;
uniform mat3 uRotA, uRotB;
uniform vec3 uOffA, uOffB;
uniform float uScaleA, uScaleB, uDrawA, uDrawB;
uniform float uGroupA, uGroupB; // two-up: 2 checkerboard, 3 triptych, 0 one model
uniform mat3 uCellA[3], uCellB[3]; // two-up: each model's own rotation, in cellOf order
uniform float uMorph, uTime, uIntro, uBeat, uPulse, uJump, uPrint;
// Page scroll at A's and B's rest (z = 1 when set): the printer lays the skyline where it will stay, not mid-glide.
uniform vec3 uEnds;
uniform int uStyle; // scroll transition: 0 legacy drift, 1 printer, 2 siphon and burst, 3 pixel scan, 4 scan right to left, 5 printer heading back to A, 6 traces, 7 lattice, 8 reels, 9 siphon heading back to A
uniform mat4 uSeeVP;
uniform vec4 uHeli;
uniform vec4 uHeliB;
uniform vec4 uHeliC;
uniform vec4 uPeer[${SKY_COPIES}];
uniform vec4 uPeerB[${SKY_COPIES}];
uniform vec4 uPeerC[${SKY_COPIES}];
uniform vec3 uAlt[3];
uniform vec4 uField; // half width and height at z=0, camera z, scroll in world units
vec4 gTint;
// 0..1 share of the fly camera's dim a mode's own light escapes (fireworks glow over the darkened city).
float gGlow;
vec3 gPivA, gPivB;
float gCellA, gCellB;
float gVis, gDust, gMove, gLatch, gSnap, gPrint;
// Off-screen (with a margin for the dot's size) under the fly-by camera.
float hidden(vec3 p) {
  vec4 c = uSeeVP * vec4(p, 1.0);
  return float(c.w < 0.1 || abs(c.x) > 1.15 * c.w || abs(c.y) > 1.15 * c.w);
}
// 0..1 visibility a mode can set for points that should vanish (not just dim) between appearances.
float gFade;

float hash1(float n) { return fract(sin(n) * 43758.5453123); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
// Fades in over 0..a and out over b..1 of a looping phase s.
float edge(float s, float a, float b) { return smoothstep(0.0, a, s) * smoothstep(1.0, b, s); }

${travel}
${sequence}
${fall}
${pulse}
${fountain}
${spray}
${firework}
${car}
${bike}
${skate}
${signal}
${rotate}
${train}
${heli}

vec3 bezier(vec3 a, vec3 b, float s) {
  vec3 d = b - a;
  vec3 side = normalize(cross(d, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 0.0, 0.0001));
  vec3 c = (a + b) * 0.5 + side * length(d) * 0.18 + vec3(0.0, 0.0, length(d) * 0.12);
  float t = 1.0 - s;
  return t * t * a + 2.0 * t * s * c + s * s * b;
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }

// Returns world position; writes hue and brightness.
vec3 shape(vec4 t, vec4 x, float draw, float id, out float hue, out float bright) {
  float mode = floor(x.w + 0.0001);
  float u = fract(x.w);
  hue = fract(t.w);
  bright = floor(t.w) / 15.0;
  vec3 p = t.xyz;
  gTint = vec4(0.0);
  gGlow = 0.0;
  gFade = 1.0;
  gSnap = 0.0;
  if (mode == 1.0) {
    float sp = 0.16 + 0.12 * hash1(id * 1.7);
    float s = fract(u + uTime * sp);
    p = bezier(t.xyz, x.xyz, s);
    // comet head brightens, tail fades
    bright *= 0.3 + 1.1 * hash1(id * 5.3) * edge(s, 0.08, 0.92);
    p += (vec3(hash1(id), hash1(id + 3.1), hash1(id + 7.3)) - 0.5) * 0.06;
  } else if (mode == 4.0) {
    p = bezier(t.xyz, x.xyz, u) + (vec3(hash1(id), hash1(id + 3.1), hash1(id + 7.3)) - 0.5) * 0.02;
  } else if (mode == 2.0) {
    float delay = hash3(x.xyz + t.xyz);
    float d = clamp(draw * 1.9 - delay * 0.9, 0.0, 1.0);
    float uu = min(u, d);
    p = mix(t.xyz, x.xyz, uu);
    float pulse = smoothstep(0.06, 0.0, abs(fract(u - uTime * 0.35 + delay) - 0.5) - 0.0);
    bright = bright * (u < d ? 1.0 : 0.0) + pulse * 0.9 * step(u, d);
    // a bright tip while the link is still drawing
    bright += smoothstep(0.04, 0.0, abs(u - d)) * (1.0 - step(1.0, d)) * 1.2;
  } else if (mode == 3.0) {
    vec3 c = x.xyz;
    float ph = hash3(c);
    float f = clamp((fract(uTime / 12.0 + ph) - 0.9) / 0.1, 0.0, 1.0);
    float ang = TAU * f * f * (3.0 - 2.0 * f);
    vec3 l = rotY(ang) * (p - c);
    p = c + l;
    p.z += 0.12 * sin(uTime * 1.1 + ph * TAU);
    bright *= 1.0 + 0.8 * sin(PI * f);
  } else if (mode == 5.0) {
    vec3 c = x.xyz;
    float sp = 0.5 + 0.5 * hash3(c);
    p = c + rotY(uTime * sp) * (p - c);
  } else if (mode == 6.0) {
    p.x += 0.04 * sin(uTime * 1.6 + p.y * 16.0 + p.z * 9.0) + 0.015 * sin(uTime * 3.1 + p.y * 41.0);
    bright *= 0.7 + 0.3 * sin(uTime * 2.3 + p.y * 30.0 + p.x * 3.0 + p.z * 11.0);
  } else if (mode == 7.0) {
    p = modeTravel(t, x, id, u, hue, bright);
  } else if (mode == 8.0) {
    p = modeSequence(t, x, id, u, hue, bright);
  } else if (mode == 9.0) {
    p = modeFall(t, x, id, u, hue, bright);
  } else if (mode == 10.0) {
    p = modePulse(t, x, id, u, hue, bright);
  } else if (mode == 11.0) {
    p = modeFountain(t, x, id, u, hue, bright);
  } else if (mode == 12.0) {
    p = modeSpray(t, x, id, u, hue, bright);
  } else if (mode == 16.0) {
    p = modeFirework(t, x, id, u, hue, bright);
  } else if (mode == 15.0) {
    p = modeCar(t, x, id, u, hue, bright);
  } else if (mode == 31.0) {
    p = modeBike(t, x, id, u, hue, bright);
  } else if (mode == 17.0) {
    p = modeSkate(t, x, id, u, hue, bright);
  } else if (mode == 18.0) {
    gTint = vec4(x.xyz, 1.0);
  } else if (mode == 30.0) {
    p = modeSignal(t, x, id, u, hue, bright);
  } else if (mode == 19.0) {
    p = modeRotate(t, x, id, u, hue, bright);
  } else if (mode == 20.0) {
    p = modeTrain(t, x, id, u, hue, bright);
  } else if (mode == 21.0) {
    p = modeHeli(t, x, id, u, hue, bright);
  } else if (mode >= 22.0 && mode < ${22 + SKY_COPIES}.0) {
    p = modePeer(int(mode - 22.0), t, x, id, u, hue, bright);
  }
  return p;
}

// Page dust: spread over the viewport frustum (not the formation), drifting up slower than the
// page scrolls, deeper points slower; wraps just off screen so the jump is never seen.
vec3 fieldPos(float id) {
  float z = -0.5 - 6.5 * hash1(id * 4.7);
  float grow = (uField.z - z) / uField.z;
  float hh = uField.y * grow * 1.15;
  float y = (hash1(id * 6.1) * 2.0 - 1.0) * hh + uField.w * (0.45 - 0.04 * -z);
  y = mod(y + hh, 2.0 * hh) - hh;
  return vec3((hash1(id * 1.9) * 2.0 - 1.0) * uField.x * grow * 1.05, y, z);
}

// Skyline: spans the viewport width along the landing's bottom edge, height capped at 36% of the view;
// it rises at 0.8x the page scroll so it lags the copy slightly.
vec3 skyPos(vec4 t, vec4 x) {
  float hs = min(uField.x * x.x, uField.y * 0.72);
  return vec3(t.x * uField.x * 0.99, -uField.y * 0.97 + t.y * hs + uField.w * 0.8, t.z);
}

float bounceOut(float t) {
  if (t < 1.0 / 2.75) return 7.5625 * t * t;
  if (t < 2.0 / 2.75) { t -= 1.5 / 2.75; return 7.5625 * t * t + 0.75; }
  if (t < 2.5 / 2.75) { t -= 2.25 / 2.75; return 7.5625 * t * t + 0.9375; }
  t -= 2.625 / 2.75;
  return 7.5625 * t * t + 0.984375;
}
// Window bottom at depth z, for a camera on the z axis.
float floorAt(float z) { return -uField.y * (uField.z - z) / uField.z; }

// Screen-normalised x and y (-1..1 across the window) of a world point, for a camera on the z axis.
vec2 screenN(vec3 p) { float g = (uField.z - p.z) / uField.z; return vec2(p.x / (uField.x * g), p.y / (uField.y * g)); }

${intro}

// Printer (owner): the old model drops and fades on the floor, then a rising, straight scan line
// deposits each dot at its spot with a short vertical drop and a flare. Exact in P, so it scrubs.
vec3 printAt(vec3 a, vec3 b, float id, float h, float P, out float k, out float glow, out float visA) {
  float t = clamp((P - h * 0.1) / 0.28, 0.0, 1.0);
  visA = 1.0 - smoothstep(0.55, 1.0, t);
  float at = 0.42 + 0.5 * (clamp(screenN(b).y, -1.0, 1.0) * 0.5 + 0.5);
  k = clamp((P - at + 0.05) / 0.05, 0.0, 1.0);
  glow = 2.2 * exp(-pow((P - at) / 0.025, 2.0));
  if (k <= 0.0) return vec3(a.x, mix(a.y, floorAt(a.z) * 0.985 + hash1(id * 3.1) * 0.14, bounceOut(t)), a.z);
  return b + vec3(0.0, 0.03 * uField.y * (1.0 - k), 0.0);
}

// Siphon (owner): the model spirals into a tight ball at the next one's centre c, which bursts into it;
// a fifth of the points are debris, thrown wide across the window before they settle.
vec3 siphonAt(vec3 a, vec3 b, vec3 c, float sc, float id, float s, float M, out float k, out float glow) {
  vec3 dir = normalize(vec3(hash1(id * 3.7), hash1(id * 4.9), hash1(id * 6.3)) * 2.0 - 1.0 + 1e-4);
  vec3 ball = c + dir * 0.14 * sc * hash1(id * 7.7);
  float u1 = smoothstep(0.3 * s, 0.3 * s + 0.25, M);
  float ang = u1 * 5.0, ca = cos(ang), sa = sin(ang);
  vec3 r = a - ball;
  vec3 pin = ball + vec3(ca * r.x - sa * r.y, sa * r.x + ca * r.y, r.z) * pow(1.0 - u1, 1.5);
  float e = clamp((M - 0.58) / 0.42, 0.0, 1.0);
  vec3 p;
  if (hash1(id * 9.1) < 0.22) {
    vec3 far = c + dir * uField.x * (1.0 + hash1(id * 2.9));
    p = e < 0.35 ? mix(pin, far, 1.0 - pow(1.0 - e / 0.35, 3.0)) : mix(far, b, smoothstep(0.35, 1.0, e));
  } else p = mix(pin, b, 1.0 - pow(1.0 - e, 4.0));
  k = e;
  glow = 0.9 * u1 * (1.0 - e) + 2.0 * exp(-pow((M - 0.58) / 0.03, 2.0));
  return p;
}

// Scroll transitions as exact paths of uMorph, so they scrub both ways; k is the point's own progress.
vec3 styled(vec3 a, vec3 b, float id, float M, out float k, out float glow, out float vis) {
  vec2 na = screenN(a) * 0.5 + 0.5, nb = screenN(b) * 0.5 + 0.5;
  float s = hash1(id * 5.31 + 0.7);
  glow = 0.0;
  vis = 1.0;
  if (uStyle == 1 || uStyle == 5) {
    // Scrolling back prints A, so whichever beat is arriving builds bottom-up.
    bool back = uStyle == 5;
    float va, kp;
    vec3 p = printAt(back ? b : a, back ? a : b, id, hash1(id * 0.731 + 0.17), back ? 1.0 - M : M, kp, glow, va);
    k = back ? 1.0 - kp : kp;
    vis = kp > 0.0 ? 1.0 : va;
    return p;
  }
  if (uStyle == 2 || uStyle == 9) {
    // Heading back (9) siphons forward into A; scrubbing style 2 backwards read as an explosion (owner).
    if (uStyle == 2) return siphonAt(a, b, uOffB, uScaleB, id, s, M, k, glow);
    float kb;
    vec3 p = siphonAt(b, a, uOffA, uScaleA, id, s, 1.0 - M, kb, glow);
    k = 1.0 - kb;
    return p;
  }
  if (uStyle >= 6) {
    float sz = uField.y * 2.0;
    if (uStyle == 6) {
      // Traces (spike): each model squashes into glowing scanlines, the lines slide old to new, then open out.
      float env = smoothstep(0.0, 0.3, M) * (1.0 - smoothstep(0.7, 1.0, M));
      float sw = smoothstep(0.35, 0.65, M + (nb.y - 0.5) * 0.12);
      float ga = (uField.z - a.z) / uField.z, gb = (uField.z - b.z) / uField.z;
      vec3 ca = vec3(a.x, ((floor(na.y * 28.0) + 0.5) / 28.0 * 2.0 - 1.0) * uField.y * ga, a.z);
      vec3 cb = vec3(b.x, ((floor(nb.y * 28.0) + 0.5) / 28.0 * 2.0 - 1.0) * uField.y * gb, b.z);
      k = sw;
      glow = 1.1 * env;
      return mix(mix(a, ca, env), mix(b, cb, env), sw);
    }
    if (uStyle == 7) {
      // Lattice (spike): the model coarsens into big cells in steps, swaps at the coarsest, then resolves.
      float q = ceil(min(M, 1.0 - M) * 2.0 * 5.0) / 5.0;
      vec3 src = M < 0.5 ? a : b;
      k = step(0.5, M);
      glow = 0.5 * q;
      if (q <= 0.0) return src;
      float g = (uField.z - src.z) / uField.z, cell = q * 0.11 * sz;
      vec2 sp = src.xy / g;
      vec2 c = (floor(sp / cell) + 0.5) * cell + (vec2(hash1(id * 2.3), hash1(id * 4.1)) - 0.5) * cell * 0.3;
      return vec3(c * g, src.z);
    }
    // Reels (spike): screen columns roll down like slot reels, carrying the old model out and the new one in,
    // stopping left to right with no bounce; the swap happens off screen.
    float r = floor(clamp(nb.x, 0.0, 0.999) * 16.0), ra = floor(clamp(na.x, 0.0, 0.999) * 16.0);
    float ua = clamp(M / (0.55 + 0.45 * ra / 15.0), 0.0, 1.0), ub = clamp(M / (0.55 + 0.45 * r / 15.0), 0.0, 1.0);
    float ea = ua * ua * (3.0 - 2.0 * ua), eb = ub * ub * (3.0 - 2.0 * ub);
    // Old until its own reel has carried it off screen; a dot can join its new reel already in view.
    k = step(0.5, ea);
    if (ea < 0.5) return a - vec3(0.0, 2.0 * ea * sz * (uField.z - a.z) / uField.z, 0.0);
    return b + vec3(0.0, 2.0 * (1.0 - eb) * sz * (uField.z - b.z) / uField.z, 0.0);
  }
  // Pixel scan: a vertical line sweeps across (style 4 right to left); behind it each point is already where it belongs.
  if (uStyle == 4) { na.x = 1.0 - na.x; nb.x = 1.0 - nb.x; }
  float x = mix(-0.08, 1.08, M);
  float gone = step(na.x, x), here = step(nb.x, x);
  k = here;
  vis = max(here, 1.0 - gone);
  glow = 2.0 * exp(-pow((x - mix(na.x, nb.x, here)) / 0.012, 2.0));
  return mix(a, b, here);
}

// Each two-up model turns about its own cell centre; cells match composite.ts GRID (16 x 9).
${trioPivotGlsl()}
float trioDim(float g, float id) {
  float f = floor(g / 10.0) - 1.0;
  return f < -0.5 || abs(mod(id, 3.0) - f) < 0.5 ? 1.0 : 0.3;
}
vec3 pivotOf(vec3 p, float g, float id) {
  g = mod(g, 10.0);
  if (g < 1.5) return vec3(0.0);
  if (g > 3.5) return trioPivot(g, mod(id, 3.0));
  if (g < 2.5) return p.x >= 0.0 ? vec3(4.0, 2.25, 0.0) : vec3(-4.0, -2.25, 0.0);
  return vec3(clamp(floor(p.x / (16.0 / 3.0) + 0.5), -1.0, 1.0) * (16.0 / 3.0), 2.25, 0.0);
}
// Which model a point belongs to (-1 for one model); same branches as pivotOf, order as cells.ts cellPivots.
float cellOf(vec3 p, float g, float id) {
  g = mod(g, 10.0);
  if (g < 1.5) return -1.0;
  if (g > 3.5) return mod(id, 3.0);
  if (g < 2.5) return p.x >= 0.0 ? 0.0 : 1.0;
  return clamp(floor(p.x / (16.0 / 3.0) + 0.5), -1.0, 1.0) + 1.0;
}
mat3 cellRot(mat3 one, mat3 c0, mat3 c1, mat3 c2, float c) { return c < -0.5 ? one : c < 0.5 ? c0 : c < 1.5 ? c1 : c2; }

// Blended target for particle id at texel c; hues are positions within each chapter's colour pair.
vec4 target(ivec2 c, float id, out float hA, out float hB, out float bright, out vec4 tint) {
  float bA, bB;
  vec4 xA = texelFetch(uXA, c, 0), xB = texelFetch(uXB, c, 0);
  vec4 pA = texelFetch(uTA, c, 0), pB = texelFetch(uTB, c, 0);
  float dA = float(floor(xA.w + 0.0001) == 13.0), dB = float(floor(xB.w + 0.0001) == 13.0);
  float sA = float(floor(xA.w + 0.0001) == 14.0), sB = float(floor(xB.w + 0.0001) == 14.0);
  vec3 field = fieldPos(id);
  float keep = hash1(id * 8.3 + 0.41);
  vec3 cA = pivotOf(pA.xyz, uGroupA, id), cB = pivotOf(pB.xyz, uGroupB, id);
  gPivA = cA * uScaleA + uOffA;
  gPivB = cB * uScaleB + uOffB;
  gCellA = cellOf(pA.xyz, uGroupA, id);
  gCellB = cellOf(pB.xyz, uGroupB, id);
  vec3 a = cellRot(uRotA, uCellA[0], uCellA[1], uCellA[2], gCellA) * (shape(pA, xA, uDrawA, id, hA, bA) - cA) * uScaleA + gPivA;
  bA *= trioDim(uGroupA, id);
  a = mix(mix(a, field, dA), skyPos(pA, xA), sA);
  vec4 tA = gTint;
  float fA = gFade, snA = gSnap, glA = gGlow;
  vec3 b = cellRot(uRotB, uCellB[0], uCellB[1], uCellB[2], gCellB) * (shape(pB, xB, uDrawB, id, hB, bB) - cB) * uScaleB + gPivB;
  bB *= trioDim(uGroupB, id);
  b = mix(mix(b, field, dB), skyPos(pB, xB), sB);
  if (uEnds.z > 0.5 && (uPrint > 0.0 || uStyle == 1 || uStyle == 5)) {
    a.y += sA * (uEnds.x - uField.w) * 0.8;
    b.y += sB * (uEnds.y - uField.w) * 0.8;
  }
  vec4 tB = gTint;
  float fB = gFade, snB = gSnap, glB = gGlow;
  float h = hash1(id * 0.731 + 0.17);
  // Glyph order for the name; for skyline points, 1 + their building's draw order.
  float ordA = floor(xA.w + 0.0001) == 0.0 ? xA.x : sA > 0.5 ? 1.0 + xA.y : 0.0, ordB = floor(xB.w + 0.0001) == 0.0 ? xB.x : sB > 0.5 ? 1.0 + xB.y : 0.0;
  // The skyline lifts off after the rest has started to move, so the two groups migrate in turn.
  float sky = max(sA, sB);
  float m0 = mix(h * 0.4, 0.35 + h * 0.35, sky);
  float m = smoothstep(m0, m0 + mix(0.6, 0.3, sky), uMorph);
  gMove = step(1e-5, distance(a, b));
  gPrint = 0.0;
  // Timeline jumps print (owner); see printAt.
  if (uPrint > 0.0 && gMove > 0.5) {
    // Zero velocity (2): the speed tint turned the falling model white; it keeps its colours (owner).
    gPrint = 2.0;
    float k, glow, vA;
    vec3 pr = printAt(a, b, id, h, uPrint, k, glow, vA);
    bright = mix(bA, bB, k) + glow;
    tint = vec4(mix(tA.rgb * tA.a, tB.rgb * tB.a, k), mix(tA.a, tB.a, k));
    gGlow = mix(glA, glB, k);
    gDust = 0.0;
    gSnap = 0.0;
    gVis = k > 0.0 ? (1.0 - dB * step(fract(xB.w), keep)) * fB : vA * (1.0 - dA * step(fract(xA.w), keep)) * fA;
    return vec4(pr, k);
  }
  if (uStyle > 0 && gMove > 0.5 && uJump == 0.0 && uMorph > 0.0 && uMorph < 1.0) {
    float k, glow, vis;
    vec3 ps = styled(a, b, id, uMorph, k, glow, vis);
    gPrint = 2.0;
    bright = mix(bA, bB, k) + glow;
    tint = vec4(mix(tA.rgb * tA.a, tB.rgb * tB.a, k), mix(tA.a, tB.a, k));
    gGlow = mix(glA, glB, k);
    gDust = mix(dA, dB, k);
    gSnap = 0.0;
    gVis = vis * mix((1.0 - dA * step(fract(xA.w), keep)) * fA, (1.0 - dB * step(fract(xB.w), keep)) * fB, k);
    gSkyY = k < 0.5 ? pA.y : pB.y;
    gSkyTop = k < 0.5 ? xA.z : xB.z;
    ps = introAt(ps, id, h, k < 0.5 ? sA : sB, step(0.5, gDust), k < 0.5 ? ordA : ordB, bright);
    gVis *= gIntroVis;
    tint = tint * (1.0 - gIntroTint.a) + gIntroTint;
    return vec4(ps, k);
  }
  // Jump morphs (fly-by detail): a point keeps its side (gLatch) and swaps only when both spots are off-screen.
  float jump = uJump * gMove;
  m = mix(m, mix(gLatch, uMorph, hidden(a) * hidden(b)), jump);
  vec3 p = mix(a, b, m);
  bright = mix(bA, bB, m);
  tint = vec4(mix(tA.rgb * tA.a, tB.rgb * tB.a, m), mix(tA.a, tB.a, m));
  gGlow = mix(glA, glB, m);
  gDust = mix(dA, dB, m);
  gSnap = m < 0.01 ? snA : (m > 0.99 ? snB : 0.0);
  gVis = mix((1.0 - dA * step(fract(xA.w), keep)) * fA, (1.0 - dB * step(fract(xB.w), keep)) * fB, m);
  gSkyY = m < 0.5 ? pA.y : pB.y;
  gSkyTop = m < 0.5 ? xA.z : xB.z;
  p = introAt(p, id, h, m < 0.5 ? sA : sB, step(0.5, gDust), m < 0.5 ? ordA : ordB, bright);
  gVis *= gIntroVis;
  tint = tint * (1.0 - gIntroTint.a) + gIntroTint;
  if (uIntro < 1.0 && gIntroDone < 0.5) gPrint = 1.0 + gIntroStill;
  return vec4(p, m);
}
`;

export const quadVert = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const simFrag = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uPos, uVel;
uniform int uSize;
// Rows from here on were hidden and unsimulated; they land on their targets this step.
uniform int uSnapRow;
// A rebuilt formation's changed texels (1 in uSnapMask) land on their targets this step; the rest stay put.
uniform int uSnapOn;
uniform highp sampler2D uSnapMask;
uniform float uDt, uTurb;
uniform int uDispersion;
uniform mat3 uDeltaA, uDeltaB, uCellDA[3], uCellDB[3];
uniform vec3 uMouse, uMouseVel;
uniform float uMouseOn, uRadius;
layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oVel;
${common}

// Ashima 3D simplex noise; returns the analytic gradient (webgl-noise's snoise(v, out gradient)).
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec3 snoiseGrad(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m3 = m2 * m * vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 m4 = m2 * m2;
  return 42.0 * (m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3 - 8.0 * (m3.x * x0 + m3.y * x1 + m3.z * x2 + m3.w * x3));
}
// Curl of three offset noise fields; the exact limit of the old 6-tap central difference (e = 0.1).
vec3 curl(vec3 p) {
  vec3 g1 = snoiseGrad(p), g2 = snoiseGrad(p + vec3(31.4, -12.7, 7.1)), g3 = snoiseGrad(p + vec3(-9.2, 47.3, 19.9));
  return vec3(g3.y - g2.z, g1.z - g3.x, g2.x - g1.y);
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float id = float(c.y * uSize + c.x);
  vec4 P = texelFetch(uPos, c, 0);
  vec4 V = texelFetch(uVel, c, 0);
  float hA, hB, bright;
  vec4 tint;
  gLatch = step(0.5, floor(V.w / 8.0) / 63.0);
  vec4 T = target(c, id, hA, hB, bright, tint);
  float h = hash1(id * 1.37);
  vec3 ctr = mix(uOffA, uOffB, T.w);

  // Carry particles rigidly with this frame's rotation so drags and spins don't lag behind the springs.
  mat3 dA = cellRot(uDeltaA, uCellDA[0], uCellDA[1], uCellDA[2], gCellA);
  mat3 dB = cellRot(uDeltaB, uCellDB[0], uCellDB[1], uCellDB[2], gCellB);
  vec3 pa = gPivA + dA * (P.xyz - gPivA);
  vec3 pb = gPivB + dB * (P.xyz - gPivB);
  P.xyz = mix(mix(pa, pb, T.w), P.xyz, gDust);
  V.xyz = mix(mix(dA * V.xyz, dB * V.xyz, T.w), V.xyz, gDust);
  if (gDust > 0.99 && abs(T.y - P.y) > uField.y * 1.5) { P.xyz = T.xyz; V.xyz = vec3(0.0); }
  bool fresh = c.y >= uSnapRow;
  bool landed = uSnapOn == 1 && texelFetch(uSnapMask, c, 0).r > 0.5;
  if (uJump * gMove > 0.5 || gSnap > 0.5 || fresh || landed) { P.xyz = T.xyz; V.xyz = vec3(0.0); }
  // Exact paths; intros (1) keep velocity so the speed tint flares, printers and styles (2) carry none.
  if (gPrint > 0.5) {
    oPos = vec4(T.xyz, floor(hA * 1023.0) * 1024.0 + floor(hB * 1023.0));
    vec3 v = gPrint > 1.5 ? vec3(0.0) : (T.xyz - P.xyz) / max(uDt, 1e-4);
    // An intro's first frame starts from wherever the state was; capped, that jump can't feed the springs.
    v *= min(1.0, 30.0 / max(length(v), 1e-4));
    oVel = vec4(v, floor(T.w * 63.0 + 0.5) * 8.0 + min(bright, 7.9));
    return;
  }

  // Dispersion 3 swirls each target about the formation's y axis; the others act as forces below.
  if (uDispersion == 3 && gDust < 0.5) T.xyz = ctr + rotY(uTime * (0.35 + 0.5 * hash1(id * 2.3))) * (T.xyz - ctr);

  float k = 26.0 * (0.6 + 0.8 * h);
  if (uDispersion == 2) k *= 0.1;
  // Landed dots start where the idle swirl holds their neighbours (spring = curl), so they don't visibly settle.
  if (landed && uTurb > 0.05) P.xyz += curl(T.xyz * 0.28 + vec3(0.0, 0.0, uTime * 0.07)) * uTurb / k;
  vec3 acc = (T.xyz - P.xyz) * k - V.xyz * (2.0 * sqrt(k) * 0.62);

  // transit turbulence peaks mid-morph so shapes dissolve through a current
  // Only points that change place: a detail morph leaves the rest of the city still.
  float transit = sin(PI * T.w) * gMove * (uStyle == 0 ? 1.0 : 0.08);
  float turb = uTurb + transit * 9.0;
  // The settled fly-by's 0.0175 swirl is invisible but would cost the whole noise.
  if (turb > 0.05) acc += curl(P.xyz * 0.28 + vec3(0.0, 0.0, uTime * 0.07)) * turb;

  if (uDispersion == 1) {
    vec3 rd = P.xyz - ctr;
    float rr0 = length(rd);
    float fall = 1.0 / (1.0 + 0.04 * rr0 * rr0);
    acc += rd / (rr0 + 1e-3) * sin(rr0 * 2.2 - uTime * 3.0) * 8.0 * fall;
  } else if (uDispersion == 2) {
    acc += curl(P.xyz * 0.18 + vec3(uTime * 0.11, 0.0, 0.0)) * 7.0;
  }

  // cursor: a soft ripple and glow, not a tear; rotation is the main interaction
  vec3 d = P.xyz - uMouse;
  float r2 = dot(d.xy, d.xy);
  float R = uRadius;
  float f = exp(-r2 / (R * R)) * uMouseOn;
  float rr = sqrt(r2);
  vec2 dir = d.xy / (rr + 1e-4);
  float wave = sin(rr * 7.0 - uTime * 5.0);
  // Bounded on purpose: spring stiffness caps the displacement near 0.5 world units.
  acc.xy += dir * f * (2.5 + 2.0 * wave);
  acc.z += f * 4.5 * wave;
  acc.xyz += uMouseVel * f * 0.4;

  if (gSnap > 0.5 || fresh) acc = vec3(0.0);
  vec3 vel = V.xyz + acc * uDt;
  vec3 pos = P.xyz + vel * uDt;
  // pack both chapter hues and morph progress; requires RGBA32F state
  oPos = vec4(pos, floor(hA * 1023.0) * 1024.0 + floor(hB * 1023.0));
  oVel = vec4(vel, floor(T.w * 63.0 + 0.5) * 8.0 + min(bright + f * 0.6, 7.9));
}`;

// Colour: each chapter is a two-colour pair; blended per particle by its morph progress.
const colour = /* glsl */ `
uniform vec3 uA0, uA1, uB0, uB1, uHot;
vec3 pairMix(vec3 a, vec3 b, float t) { vec3 x = mix(sqrt(a), sqrt(b), t); return x * x; }
`;

// The ground is dark, so points add light (vCol carries the gain).
const renderTail = /* glsl */ `
  vec4 clip = uProj * uView * vec4(pos, 1.0);
  // A free camera can put points behind or right at the eye; drop them outside the clip volume.
  gl_Position = clip.w < 0.1 ? vec4(0.0, 0.0, 2.0, 1.0) : clip;
  float h = hash1(id * 2.11);
  float sz = uPoint * (0.55 + 0.9 * bright + 0.5 * h) * (uCamZ / max(clip.w, 0.1));
  // Light sources (gGlow) keep a visible size and their light at any distance, as a far burst does.
  if (gGlow > 0.0) sz = max(sz, uPoint * (1.2 + 1.4 * bright));
  // A hard disc with the light of a Gaussian sprite of size sz (0.51 of its width) and a 1 px rim:
  // a falloff that scales with the sprite makes a 2x screen draw a bigger blur, not a sharper dot.
  vRad = max(0.51 * clamp(sz, 1.0, uMaxPoint), 1.0) * 0.5;
  gl_PointSize = 2.0 * vRad + 1.0;
  float sp = smoothstep(0.5, 9.0, speed);
  vec3 base = mix(pairMix(uA0, uA1, hA), pairMix(uB0, uB1, hB), m);
  // depth tint: the far side of 3D shapes cools toward the chapter's second colour
  float far = clamp((clip.w - uCamZ) / (6.0 * uFog), 0.0, 1.0);
  base = mix(base, mix(uA1, uB1, m) * 0.8, far * 0.45);
  base = base * (1.0 - tint.a) + tint.rgb;
  float depth = mix(clamp(1.0 - (clip.w - uCamZ) / (14.0 * uFog), 0.25, 1.0), 1.0, gGlow) * smoothstep(0.1, uNear, clip.w);
  vec3 col = base * (0.18 + 0.95 * bright);
  // velocity tint: fast particles flare toward the shared hot accent
  col = mix(col, uHot, sp * 0.6) * (1.0 + sp * 1.1);
  vCol = col * depth * uGain;
  // Page dust is laid out for the preset camera, so it would read as noise from a free one.
  float vis = gVis * (1.0 - gDust * uFly);
  float dim = uDim * (1.0 - gGlow);
  vCol *= (1.0 - dim) * vis;
  // Fully faded points (an off peer copy at its baked hub) must not leave a 1px speck.
  if (vis <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
`;

export const renderVert = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uPos, uVel;
uniform int uSize;
// Rows a quality step-up just revealed fade in over uFade.
uniform int uFadeRow;
uniform float uFade;
uniform mat4 uProj, uView;
uniform float uPoint, uCamZ, uGain, uDim, uFog, uMaxPoint, uFly, uNear;
out vec3 vCol;
out float vRad;
${common}
${colour}
void main() {
  int i = gl_VertexID;
  ivec2 c = ivec2(i % uSize, i / uSize);
  float id = float(i);
  vec4 P = texelFetch(uPos, c, 0);
  vec4 V = texelFetch(uVel, c, 0);
  vec3 pos = P.xyz;
  float hA = floor(P.w / 1024.0) / 1023.0;
  float hB = mod(P.w, 1024.0) / 1023.0;
  float m = floor(V.w / 8.0) / 63.0;
  float bright = mod(V.w, 8.0);
  float speed = length(V.xyz);
  // Tones come from the targets, not the state texels, which have no room for them.
  float tA, tB, tBright;
  vec4 tint;
  gLatch = m;
  target(c, id, tA, tB, tBright, tint);
  if (c.y >= uFadeRow) gVis *= uFade;
  ${renderTail}
}`;

// Reduced motion / no float render targets: positions computed straight from targets.
export const staticVert = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform int uSize;
uniform mat4 uProj, uView;
uniform float uPoint, uCamZ, uGain, uDim, uFog, uMaxPoint, uFly, uNear;
out vec3 vCol;
out float vRad;
${common}
${colour}
void main() {
  int i = gl_VertexID;
  ivec2 c = ivec2(i % uSize, i / uSize);
  float id = float(i);
  float hA, hB, bright;
  vec4 tint;
  gLatch = uMorph;
  vec4 T = target(c, id, hA, hB, bright, tint);
  vec3 pos = T.xyz;
  float m = T.w;
  float speed = 0.0;
  ${renderTail}
}`;

export const pointFrag = /* glsl */ `#version 300 es
precision highp float;
in vec3 vCol;
in float vRad;
out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5) * (2.0 * vRad + 1.0);
  float a = clamp(vRad + 0.5 - r, 0.0, 1.0);
  if (a <= 0.0) discard;
  o = vec4(vCol * a, 1.0);
}`;
