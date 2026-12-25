/**
 * Background stars computed per pixel, so they are sharp at any resolution and can be bent by
 * the black hole. `pixel` is the angular size of a screen pixel. Needs NOISE_GLSL.
 */
export const STARS_GLSL = `
vec3 starColor(float t) {
  // Cool orange dwarfs to hot blue ones, most of them near white.
  vec3 warm = vec3(1.0, 0.56, 0.28);
  vec3 white = vec3(1.0, 0.94, 0.88);
  vec3 blue = vec3(0.55, 0.72, 1.0);
  return t < 0.5 ? mix(warm, white, smoothstep(0.0, 0.42, t)) : mix(white, blue, smoothstep(0.55, 1.0, t));
}
/** One layer: at most one star per cell of a grid on the faces of a cube. */
vec3 starLayer(vec3 d, float grid, float chance, float gain, float pixel, int layer) {
  vec3 a = abs(d);
  int face;
  vec2 uv;
  float major;
  if (a.x >= a.y && a.x >= a.z) { face = d.x > 0.0 ? 0 : 1; uv = d.yz; major = a.x; }
  else if (a.y >= a.z) { face = d.y > 0.0 ? 2 : 3; uv = d.zx; major = a.y; }
  else { face = d.z > 0.0 ? 4 : 5; uv = d.xy; major = a.z; }
  // Equal angles per cell instead of equal lengths keep the density even over the sphere.
  vec2 g = atan(uv / major) * (4.0 / 3.14159265) * grid;
  vec2 cell = floor(g);
  ivec3 key = ivec3(ivec2(cell) + 4096, face * 16 + layer);
  vec3 h = hash3(key);
  if (h.z > chance) return vec3(0.0);
  vec3 k = hash3(key + ivec3(0, 0, 977));
  vec2 offset = (g - cell - 0.2 - 0.6 * h.xy) * (3.14159265 / 4.0) / grid;
  // Few bright ones, very many faint ones.
  float magnitude = pow(k.x, 14.0) + 0.02 * k.x * k.x;
  // Bright stars look larger; no star is smaller than the pixel, so none of them flickers.
  float size = max(pixel * 0.62, 0.00042 * (0.55 + 1.5 * sqrt(magnitude)));
  float spot = exp(-dot(offset, offset) / (size * size));
  float energy = magnitude * gain * min(1.0, 5.0e-7 / (size * size) + 0.25);
  float glow = 0.018 * magnitude * exp(-length(offset) / (size * 4.2));
  return starColor(k.y) * (spot * energy + glow * gain);
}
vec3 starField(vec3 d, float amount, float pixel) {
  // Real skies are uneven: loose swarms with emptier places between them.
  float swarm = amount * (0.55 + 1.1 * smoothstep(-0.35, 0.5, noise(d * 2.7) + 0.5 * noise(d * 7.0)));
  return starLayer(d, 24.0, 0.3 * swarm, 14.0, pixel, 0)
    + starLayer(d, 74.0, 0.24 * swarm, 4.2, pixel, 1)
    + starLayer(d, 210.0, 0.3 * swarm, 1.5, pixel, 2);
}
`;
