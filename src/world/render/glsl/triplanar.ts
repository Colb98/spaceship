/**
 * Reads a tiling detail texture from three sides. The texture holds slopes in xy, a height in z
 * and a second tone in w. The result is a slope vector in object space and the height.
 */
export const TRIPLANAR_GLSL = `
vec3 triplanarWeights(vec3 n) {
  vec3 w = abs(n);
  w = w * w * w * w;
  return w / (w.x + w.y + w.z);
}
vec4 triplanar(sampler2D map, vec3 p, vec3 w) {
  vec4 x = texture(map, p.zy);
  vec4 y = texture(map, p.xz + 0.37);
  vec4 z = texture(map, p.xy + 0.71);
  vec2 sx = x.xy * 2.0 - 256.0 / 255.0;
  vec2 sy = y.xy * 2.0 - 256.0 / 255.0;
  vec2 sz = z.xy * 2.0 - 256.0 / 255.0;
  vec3 slope = vec3(0.0, sx.y, sx.x) * w.x + vec3(sy.x, 0.0, sy.y) * w.y + vec3(sz.x, sz.y, 0.0) * w.z;
  return vec4(slope, x.z * w.x + y.z * w.y + z.z * w.z);
}
`;
