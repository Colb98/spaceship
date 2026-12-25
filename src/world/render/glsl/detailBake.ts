import { NOISE_GLSL } from './noise';

/** Ground of planets and rocks, cracked ice, hull plates of wrecks, tops of clouds,
 * waves, and streaks of gas that run along v. */
export type DetailKind = 'rock' | 'ice' | 'metal' | 'cloud' | 'water' | 'streaks';

const HEIGHTS: Readonly<Record<DetailKind, string>> = {
  rock: `
  vec3 w = vec3(tile(uv, 4.0, 1.0), tile(uv, 4.0, 2.0), 0.0);
  float broad = tileFbm(uv + w.xy * 0.06, 3.0, 6, 3.0);
  float crest = 0.0;
  float size = 0.5;
  float freq = 5.0;
  vec2 q = uv + w.yx * 0.05;
  for (int i = 0; i < 5; i++) {
    crest += (1.0 - abs(tile(q, freq, 11.0 + float(i))) * 2.2) * size;
    freq *= 2.0;
    size *= 0.5;
  }
  vec4 stones = tileCells(uv + w.xy * 0.02, 11.0, 5.0);
  vec4 gravel = tileCells(uv, 34.0, 6.0);
  vec4 plates = tileCells(uv + w.xy * 0.07, 5.0, 7.0);
  float crack = smoothstep(0.0, 0.07, plates.y - plates.x);
  float h = 0.42 + broad * 0.62 + crest * 0.24;
  h += smoothstep(0.4, 0.05, stones.x) * step(0.7, stones.z) * 0.12;
  h += smoothstep(0.42, 0.1, gravel.x) * step(0.5, gravel.z) * 0.06;
  h -= (1.0 - crack) * 0.035 * smoothstep(-0.1, 0.25, w.x);
  // Pits left by impacts of three sizes.
  for (int i = 0; i < 3; i++) {
    vec4 pits = tileCells(uv + 0.31 * float(i), 6.0 * exp2(float(i)), 8.0 + float(i));
    float size = mix(0.1, 0.36, pits.w * pits.w);
    float r = pits.x / size;
    float depth = size * 0.62 / exp2(float(i));
    h += step(0.5, pits.z) * depth
      * ((r < 1.0 ? r * r - 1.0 : 0.0) + exp(-(r - 1.0) * (r - 1.0) * 16.0) * 0.4);
  }
  return h;`,
  ice: `
  vec2 w = vec2(tile(uv, 3.0, 1.0), tile(uv, 3.0, 2.0));
  vec4 plates = tileCells(uv + w * 0.05, 4.0, 3.0);
  vec4 shards = tileCells(uv + w * 0.08, 13.0, 4.0);
  float h = 0.5 + tileFbm(uv + w * 0.04, 4.0, 6, 5.0) * 0.32;
  h += plates.z * 0.16 + shards.z * 0.07;
  h -= smoothstep(0.06, 0.0, plates.y - plates.x) * 0.24;
  h -= smoothstep(0.05, 0.0, shards.y - shards.x) * 0.1;
  return h;`,
  cloud: `
  // Cauliflower heads: rounded cells on rounded cells, pulled apart by wind.
  vec2 w = vec2(tileFbm(uv, 3.0, 4, 1.0), tileFbm(uv, 3.0, 4, 2.0));
  vec2 q = uv + w * 0.09;
  float heads = 0.0;
  float size = 0.5;
  float freq = 5.0;
  for (int i = 0; i < 4; i++) {
    float x = tileCells(q, freq, 20.0 + float(i)).x;
    heads += (1.0 - x * x * 1.3) * size;
    freq *= 2.3;
    freq = floor(freq);
    size *= 0.52;
  }
  return clamp(0.12 + heads * 0.55 + tileFbm(q, 3.0, 7, 4.0) * 0.65, 0.0, 1.0);`,
  streaks: `
  // Bent a little by large eddies, then drawn out along the orbit.
  vec2 w = vec2(tile(uv, 4.0, 1.0), tile(uv, 5.0, 2.0));
  vec2 q = uv + w * vec2(0.05, 0.035);
  float h = 0.5;
  float size = 0.42;
  vec2 freq = vec2(8.0, 7.0);
  for (int i = 0; i < 7; i++) {
    h += tileLong(q, freq, 60.0 + float(i)) * size;
    freq = floor(freq * vec2(1.95, 1.8));
    size *= 0.66;
  }
  return h;`,
  water: `
  vec2 w = vec2(tile(uv, 5.0, 1.0), tile(uv, 5.0, 2.0)) * 0.03;
  float h = 0.5;
  float size = 0.2;
  float freq = 7.0;
  for (int i = 0; i < 6; i++) {
    // Crests are sharper than troughs.
    float n = 1.0 - abs(tile(uv + w * (1.0 + float(i) * 0.4), freq, 30.0 + float(i))) * 2.0;
    h += (n * n - 0.4) * size;
    freq = floor(freq * 1.9);
    size *= 0.52;
  }
  return h;`,
  metal: `
  // Plates of several sizes with narrow gaps, some of them raised or missing.
  float h = 0.55;
  float freq = 3.0;
  for (int i = 0; i < 3; i++) {
    vec2 g = uv * freq;
    float row = floor(g.y);
    g.x += mod(row, 2.0) * 0.5;
    vec2 cell = mod(floor(g), freq);
    vec3 r = hash3(ivec3(cell, i + 40));
    vec2 f = fract(g);
    vec2 edge = min(f, 1.0 - f);
    float gap = smoothstep(0.0, 0.035, min(edge.x, edge.y));
    float on = step(0.35, r.y);
    h += (r.x - 0.5) * 0.14 * on * gap / (1.0 + float(i) * 0.6);
    h -= (1.0 - gap) * 0.1 / (1.0 + float(i));
    vec2 bolt = abs(fract(f * 6.0) - 0.5);
    h += smoothstep(0.2, 0.1, length(bolt)) * step(min(edge.x, edge.y), 0.09) * gap * 0.035 * step(0.5, r.z);
    freq *= i == 0 ? 2.0 : 3.0;
  }
  // Dents and torn spots.
  h += tileFbm(uv, 4.0, 5, 3.0) * 0.1;
  float torn = smoothstep(0.24, 0.36, tileFbm(uv, 3.0, 5, 9.0));
  h -= torn * 0.16;
  return h;`,
};

/** Tiling height field: slopes in xy, height in z, a loose tone in w. */
export function detailFragment(kind: DetailKind): string {
  return `${NOISE_GLSL}
varying vec2 vUv;
uniform float size;
uniform float steepness;

/** Gradient noise that repeats after freq cells. */
float tile(vec2 uv, float freq, float seed) {
  vec2 p = uv * freq;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    vec2 g = hash3(ivec3(mod(i + o, freq), int(seed) + 100)).xy * 2.0 - 1.0;
    r[k] = dot(g, f - o);
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
/** The same with different cell counts in both directions. */
float tileLong(vec2 uv, vec2 freq, float seed) {
  vec2 p = uv * freq;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    vec2 g = hash3(ivec3(mod(i + o, freq), int(seed) + 100)).xy * 2.0 - 1.0;
    r[k] = dot(g, f - o);
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float tileFbm(vec2 uv, float freq, int octaves, float seed) {
  float sum = 0.0;
  float size = 0.6;
  for (int i = 0; i < octaves; i++) {
    sum += tile(uv, freq, seed + float(i) * 7.0) * size;
    freq *= 2.0;
    size *= 0.5;
  }
  return sum;
}
vec4 tileCells(vec2 uv, float freq, float seed) {
  vec2 p = uv * freq;
  vec2 i = floor(p);
  vec2 f = p - i;
  float a = 9.0;
  float b = 9.0;
  vec2 id = vec2(0.0);
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++) {
      vec2 o = vec2(x, y);
      vec3 h = hash3(ivec3(mod(i + o, freq), int(seed) + 300));
      vec3 k = hash3(ivec3(mod(i + o, freq), int(seed) + 700));
      float d = length(o + h.xy - f);
      if (d < a) { b = a; a = d; id = k.xy; } else if (d < b) { b = d; }
    }
  return vec4(a, b, id);
}
float heightOf(vec2 uv) {
  ${HEIGHTS[kind]}
}
void main() {
  float h = heightOf(vUv);
  float e = 1.0 / size;
  float du = heightOf(vUv + vec2(e, 0.0)) - heightOf(vUv - vec2(e, 0.0));
  float dv = heightOf(vUv + vec2(0.0, e)) - heightOf(vUv - vec2(0.0, e));
  vec2 slope = vec2(du, dv) * steepness / (2.0 * e);
  float tone = tileFbm(vUv, 6.0, 5, 50.0) + 0.5;
  gl_FragColor = vec4(clamp(slope * 0.5 + 128.0 / 255.0, 0.0, 1.0), clamp(h, 0.0, 1.0), clamp(tone, 0.0, 1.0));
}`;
}
