/** Hashes, gradient noise and its sums. Integer hashing, so there are no visible periods. */
export const NOISE_GLSL = `
uvec3 pcg3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec3 cell) {
  return vec3(pcg3(uvec3(cell))) * (1.0 / 4294967295.0);
}
float corner(ivec3 c, ivec3 o, vec3 f) {
  return dot(hash3(c + o) * 2.0 - 1.0, f - vec3(o));
}
/** Gradient noise, about -0.8 to 0.8. */
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec3 c = ivec3(i);
  return mix(
    mix(mix(corner(c, ivec3(0, 0, 0), f), corner(c, ivec3(1, 0, 0), f), u.x),
        mix(corner(c, ivec3(0, 1, 0), f), corner(c, ivec3(1, 1, 0), f), u.x), u.y),
    mix(mix(corner(c, ivec3(0, 0, 1), f), corner(c, ivec3(1, 0, 1), f), u.x),
        mix(corner(c, ivec3(0, 1, 1), f), corner(c, ivec3(1, 1, 1), f), u.x), u.y), u.z);
}
// Turning the domain between octaves hides the axes of the lattice.
const mat3 OCTAVE = mat3(0.0, 1.6, 1.2, -1.6, 0.72, -0.96, -1.2, -0.96, 1.28);
float fbm(vec3 p, int octaves) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < octaves; i++) {
    sum += size * noise(p);
    p = OCTAVE * p + 7.31;
    size *= 0.5;
  }
  return sum * 1.35;
}
/** Sharp crests, 0 to about 1. */
float ridged(vec3 p, int octaves) {
  float sum = 0.0;
  float size = 0.55;
  float weight = 1.0;
  for (int i = 0; i < octaves; i++) {
    float n = 1.0 - abs(noise(p)) * 1.9;
    n = max(n, 0.0);
    n *= n * weight;
    sum += size * n;
    weight = clamp(n * 1.8, 0.0, 1.0);
    p = OCTAVE * p + 3.17;
    size *= 0.5;
  }
  return sum;
}
vec3 warp3(vec3 p, int octaves) {
  return vec3(fbm(p, octaves), fbm(p + vec3(31.4, 11.7, -5.2), octaves),
    fbm(p + vec3(-17.3, 47.1, 23.9), octaves));
}
/** Distances to the nearest and second nearest cell point; zw identify the nearest cell. */
vec4 cells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  float a = 9.0;
  float b = 9.0;
  vec3 id = vec3(0.0);
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        ivec3 o = ivec3(x, y, z);
        vec3 h = hash3(ivec3(i) + o);
        vec3 r = vec3(o) + h - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; id = h; } else if (d < b) { b = d; }
      }
  return vec4(sqrt(a), sqrt(b), id.xy);
}
`;
