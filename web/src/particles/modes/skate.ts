// Laps an ellipse about t.xyz: x.xz is the long semi-axis, x.y the short one's ratio (its sign the direction).
// Speed hashes x, not id, so every point of one skater (body and head) moves together.
export const skate = /* glsl */ `
vec3 modeSkate(vec4 t, vec4 x, float id, float u, inout float hue, inout float bright) {
  vec3 a = vec3(x.x, 0.0, x.z);
  vec3 b = vec3(-x.z, 0.0, x.x) * x.y;
  float h = hash3(x.xyz);
  float th = 6.2831853 * u + uTime * (0.018 + 0.03 * h) / max(length(a), 1e-3);
  float k = floor(hash1(h * 91.7) * 5.0);
  vec3 jacket = k < 1.0 ? vec3(0.86, 0.12, 0.1) : k < 2.0 ? vec3(0.1, 0.32, 0.78) : k < 3.0 ? vec3(0.95, 0.62, 0.08) : k < 4.0 ? vec3(0.1, 0.55, 0.35) : vec3(0.55, 0.15, 0.6);
  gTint = vec4(jacket, 0.9);
  return t.xyz + a * cos(th) + b * sin(th);
}`;
