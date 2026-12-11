import { L_RUN, L_SERVICES, arcs, timetable } from "../formations/chicago-l";
import { planToWorld, VM, WM } from "../formations/chicago-frame";

// The L's paths and timetables are baked into the shader as constants: one copy serves every point of every train.
const f = (v: number) => v.toFixed(5);
const verts: string[] = [];
const legs: string[] = [];
const svc: string[] = [];
const per: string[] = [];
for (const sv of L_SERVICES) {
  const at = arcs(sv.path);
  const tt = timetable(sv);
  svc.push(`ivec4(${verts.length}, ${sv.path.length}, ${legs.length}, ${tt.legs.length})`);
  per.push(`vec2(${f(tt.period)}, ${f(tt.length)})`);
  sv.path.forEach((p, i) => {
    const [x, y, z] = planToWorld(p[0]!, p[1]!, L_RUN.deck);
    verts.push(`vec4(${f(x)}, ${f(y)}, ${f(z)}, ${f(at[i]!)})`);
  });
  for (const g of tt.legs) legs.push(`vec4(${g.map(f).join(", ")})`);
}
const rgb = L_SERVICES.map((sv) => `vec3(${sv.rgb.map(f).join(", ")})`);

// aux: service, the train's phase in its period, metres behind the head; u: 0-.25 left window, -.5 right, -.75 head, tail.
// Snapped, so the train tracks its path exactly; points off either map edge fade out.
export const train = /* glsl */ `
const vec4 LV[${verts.length}] = vec4[](${verts.join(", ")});
const vec4 LLEG[${legs.length}] = vec4[](${legs.join(", ")});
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
  float head = 0.0;
  for (int i = 0; i < ${legs.length}; i++) {
    if (i >= r.w) break;
    vec4 g = LLEG[r.z + i];
    if (tau < g.x) { head = g.y; break; }
    float f = (tau - g.x) / g.w;
    if (f < 1.0 || i == r.w - 1) { head = g.y + g.z * lEase(min(f, 1.0), i > 0, i < r.w - 1); break; }
  }
  float a = head - x.z;
  gFade = smoothstep(0.0, 30.0, a) * smoothstep(pr.y, pr.y - 30.0, a);
  a = clamp(a, 0.0, pr.y);
  vec4 v0 = LV[r.x], v1 = LV[r.x + 1];
  for (int i = 0; i < ${verts.length}; i++) {
    if (i >= r.y - 1) break;
    v0 = LV[r.x + i];
    v1 = LV[r.x + i + 1];
    if (a <= v1.w) break;
  }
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
