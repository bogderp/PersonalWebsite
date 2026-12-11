import { L_RUN, L_SERVICES, arcs, timetable } from "../formations/chicago-l";
import { planToWorld, VM, WM } from "../formations/chicago-frame";

const f = (v: number) => v.toFixed(5);
const bits = (n: number) => Math.ceil(Math.log2(n + 1));

// Path vertices (x, y, z, arc) then timetable legs, one texel each, in a data texture (engine binds it as uLT):
// as constant GLSL arrays they cost ~15% of sim time under software GL even while no train point runs.
const verts: number[][] = [];
const legs: number[][] = [];
const svc: string[] = [];
const per: string[] = [];
let maxLegs = 0;
let maxVerts = 0;
for (const sv of L_SERVICES) {
  const at = arcs(sv.path);
  const tt = timetable(sv);
  maxLegs = Math.max(maxLegs, tt.legs.length);
  maxVerts = Math.max(maxVerts, sv.path.length);
  svc.push(`ivec4(${verts.length}, ${sv.path.length}, ${legs.length}, ${tt.legs.length})`);
  per.push(`vec2(${f(tt.period)}, ${f(tt.length)})`);
  sv.path.forEach((p, i) => {
    const [x, y, z] = planToWorld(p[0]!, p[1]!, L_RUN.deck);
    verts.push([x, y, z, at[i]!]);
  });
  for (const g of tt.legs) legs.push(g);
}
const rgb = L_SERVICES.map((sv) => `vec3(${sv.rgb.map(f).join(", ")})`);
const LEG0 = verts.length;

/** Texels for the uLT data texture: RGBA32F, one row. */
export const L_TABLE = { width: verts.length + legs.length, data: new Float32Array([...verts, ...legs].flat()) };

// aux: service, the train's phase in its period, metres behind the head; u: 0-.25 left window, -.5 right, -.75 head, tail.
// Snapped, so the train tracks its path exactly; points off either map edge fade out.
export const train = /* glsl */ `
uniform highp sampler2D uLT;
vec4 lTex(int i) { return texelFetch(uLT, ivec2(i, 0), 0); }
const ivec4 LSVC[${svc.length}] = ivec4[](${svc.join(", ")});
const vec2 LPER[${per.length}] = vec2[](${per.join(", ")});
const vec3 LRGB[${rgb.length}] = vec3[](${rgb.join(", ")});
float lEase(float f, bool a, bool b) {
  if (a && b) return f - sin(6.2831853 * f) / 6.2831853;
  if (a) return 1.0 - cos(f * 1.5707963);
  if (b) return sin(f * 1.5707963);
  return f;
}
vec3 modeTrain(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  int s = int(x.x + 0.5);
  ivec4 r = LSVC[s];
  vec2 pr = LPER[s];
  float tau = mod(uTime + x.y * pr.x, pr.x);
  // Binary searches (legs sorted by time, vertices by arc): a linear scan cost ~15% of sim time on software GL.
  int lo = 0, hi = r.w - 1;
  for (int k = 0; k < ${bits(maxLegs)}; k++) {
    if (lo >= hi) break;
    int mid = (lo + hi) / 2;
    vec4 m = lTex(${LEG0} + r.z + mid);
    if (tau < m.x + m.w) hi = mid; else lo = mid + 1;
  }
  vec4 g = lTex(${LEG0} + r.z + lo);
  float f = (tau - g.x) / g.w;
  float head = tau < g.x ? g.y : g.y + g.z * lEase(min(f, 1.0), lo > 0, lo < r.w - 1);
  float a = head - x.z;
  gFade = smoothstep(0.0, 30.0, a) * smoothstep(pr.y, pr.y - 30.0, a);
  a = clamp(a, 0.0, pr.y);
  lo = 0; hi = r.y - 2;
  for (int k = 0; k < ${bits(maxVerts)}; k++) {
    if (lo >= hi) break;
    int mid = (lo + hi) / 2;
    if (a <= lTex(r.x + mid + 1).w) hi = mid; else lo = mid + 1;
  }
  vec4 v0 = lTex(r.x + lo), v1 = lTex(r.x + lo + 1);
  vec3 p = mix(v0.xyz, v1.xyz, clamp((a - v0.w) / max(v1.w - v0.w, 1e-3), 0.0, 1.0));
  vec2 d = normalize(v1.xz - v0.xz + 1e-6);
  vec3 right = vec3(-d.y, 0.0, d.x);
  float k = floor(u * 4.0);
  float side = k < 0.5 ? -1.3 : (k < 1.5 ? 1.3 : 0.0);
  p += right * (${f(L_RUN.lane)} + side) * ${f(WM)};
  p.y += (k < 1.5 ? 2.2 : 1.2) * ${f(VM)};
  vec3 c = mix(LRGB[s], vec3(1.0, 0.9, 0.7), 0.2);
  gTint = vec4(k < 1.5 ? c : (k < 2.5 ? vec3(1.0, 0.95, 0.8) : vec3(1.0, 0.15, 0.08)), 1.0);
  gSnap = 1.0;
  return p;
}`;
