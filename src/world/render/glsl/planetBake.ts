import type { PlanetKind } from '@/world/gen/types';

import { NOISE_GLSL } from './noise';

/**
 * Surfaces are baked in two steps. The first writes the height and two masks whose meaning
 * depends on the planet type; the second reads that map with its blurred levels and derives
 * colour, slopes, occlusion, glow and clouds.
 */
const HEIGHT_HEAD = `
${NOISE_GLSL}
varying vec3 vDirection;
uniform vec3 offset;
uniform float seaLevel;
uniform float craterAmount;

/** Craters of one size: bowl, raised rim, and rays of bright dust. x height, y dust. */
vec2 craterLayer(vec3 d, float freq, float chance, float seed) {
  vec3 p = d * freq + offset;
  vec3 i = floor(p);
  float height = 0.0;
  float rays = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        vec3 cell = i + vec3(x, y, z);
        vec3 h = hash3(ivec3(cell) + int(seed) * 131);
        vec3 k = hash3(ivec3(cell) - int(seed) * 57 - 911);
        if (k.x > chance) continue;
        vec3 center = cell + 0.5 + (h - 0.5) * 0.8 - offset;
        // Only cells next to the surface make a crater, pulled onto it.
        float off = abs(length(center) - freq);
        if (off > 0.55) continue;
        center = normalize(center) * freq;
        float radius = mix(0.14, 0.42, k.y * k.y);
        vec3 away = d * freq - center;
        float r = length(away) / radius;
        if (r > 3.2) continue;
        // Rims are never perfect circles.
        r *= 1.0 + 0.12 * noise(d * freq * 3.0 + h * 20.0);
        float bowl = r < 1.0 ? (r * r - 1.0) * mix(1.0, 0.55, smoothstep(0.3, 0.42, radius)) : 0.0;
        float rim = exp(-(r - 1.0) * (r - 1.0) * 26.0) * 0.42;
        float apron = r > 1.0 ? exp(-(r - 1.0) * 2.6) * 0.22 : 0.0;
        float peak = smoothstep(0.32, 0.4, radius) * exp(-r * r * 30.0) * 0.42;
        height += (bowl + rim + apron + peak) * radius * 2.0;
        // Young craters throw bright rays.
        if (k.z > 0.82) {
          vec3 dir = normalize(away + 1e-4);
          float ray = smoothstep(0.05, 0.6, noise(dir * 5.5 + h * 31.0) + 0.12);
          rays += exp(-max(r - 0.8, 0.0) * 1.1) * (0.35 + ray) * step(r, 3.2) * (1.0 - r / 3.2);
        }
      }
  return vec2(height, rays);
}

/** All crater sizes, each a little weaker than the last. */
vec2 craters(vec3 d) {
  vec2 sum = craterLayer(d, 2.3, 0.45, 1.0) * vec2(0.17, 0.6);
  sum += craterLayer(d, 5.6, 0.6, 2.0) * vec2(0.095, 0.8);
  sum += craterLayer(d, 13.0, 0.7, 3.0) * vec2(0.05, 0.6);
  sum += craterLayer(d, 31.0, 0.75, 4.0) * vec2(0.024, 0.45);
  sum += craterLayer(d, 74.0, 0.8, 5.0) * vec2(0.011, 0.35);
  return sum * craterAmount;
}

/** Splits a height so that half floats keep fine steps. */
vec2 splitHeight(float h) {
  float coarse = floor(h * 64.0) / 64.0;
  return vec2(coarse, h - coarse);
}
`;

const HEIGHT_BODY: Readonly<Record<PlanetKind, string>> = {
  rocky: `
  vec3 q = d * 1.5 + offset;
  vec3 w = warp3(q, 4);
  float basins = fbm(q + w * 0.8, 9);
  float crests = ridged(q * 2.2 + w, 8);
  float highland = smoothstep(-0.12, 0.28, basins);
  height = 0.5 + basins * 0.34 + crests * 0.12 * highland;
  // Old lava filled the low ground and left it flat and dark.
  float plain = smoothstep(0.02, -0.16, basins + 0.12 * fbm(q * 3.0, 5));
  height = mix(height, 0.41 + 0.02 * fbm(q * 9.0, 5), plain * 0.85);
  vec2 pits = craters(d);
  height += pits.x * mix(1.0, 0.6, plain);
  height += fbm(d * 42.0 + offset, 5) * 0.012;
  a = plain;
  b = clamp(pits.y, 0.0, 1.0);`,
  desert: `
  vec3 q = d * 1.35 + offset;
  vec3 w = warp3(q, 4);
  float land = fbm(q + w * 0.9, 8);
  // Terraces: hard and soft layers of rock wear down at different speeds.
  float level = (land * 0.5 + 0.5) * 7.0;
  float stepped = (floor(level) + smoothstep(0.32, 0.78, fract(level))) / 7.0;
  height = mix(land * 0.5 + 0.5, stepped, 0.72) * 0.62 + 0.2;
  // Canyons follow the zero line of a warped noise.
  float river = abs(fbm(q * 1.1 + w * 1.5 + 40.0, 6));
  float canyon = smoothstep(0.075, 0.0, river) * smoothstep(-0.15, 0.2, land);
  height -= canyon * 0.2;
  // Dunes in the low plains.
  float plain = smoothstep(0.03, -0.14, land);
  vec3 wind = normalize(vec3(0.8, 0.25, 0.5) + w * 0.35);
  float wave = dot(d, wind) * 160.0 + fbm(d * 9.0 + offset, 5) * 9.0;
  float dune = pow(0.5 + 0.5 * sin(wave), 1.8) * (0.55 + 0.45 * noise(d * 26.0));
  height += plain * dune * 0.022;
  vec2 pits = craters(d);
  height += pits.x * 0.7;
  height += ridged(q * 12.0 + w * 2.0, 6) * 0.026 * (1.0 - plain);
  a = fract(level * 1.0) * 0.5 + 0.5 * clamp(canyon + plain, 0.0, 1.0);
  b = clamp(plain * (0.5 + dune), 0.0, 1.0);`,
  lava: `
  vec3 q = d * 1.45 + offset;
  vec3 w = warp3(q, 4);
  float land = fbm(q + w * 1.1, 8);
  float crests = ridged(q * 2.6 + w * 1.4, 8);
  height = 0.46 + land * 0.36 + crests * 0.2 * smoothstep(-0.1, 0.3, land);
  // Crust plates at two sizes; the melt shows between them.
  vec4 big = cells(d * 9.0 + offset + w * 0.9);
  vec4 small = cells(d * 34.0 + offset + w * 2.2);
  float seams = smoothstep(0.13, 0.0, big.y - big.x) + 0.55 * smoothstep(0.12, 0.0, small.y - small.x);
  float shore = seaLevel - 0.02 + fbm(d * 20.0 + offset, 5) * 0.03;
  float sea = smoothstep(shore + 0.02, shore - 0.04, height);
  float heat = fbm(q * 2.6 + w * 2.4 + 12.0, 6) * 0.5 + 0.5;
  // Seas carry a broken skin; land glows only in cracks that run down from the hot spots.
  float skin = smoothstep(0.3, 0.72, heat);
  float hotspot = smoothstep(0.42, 0.7, fbm(q * 1.6 + 77.0, 4) * 0.5 + 0.5);
  float veins = smoothstep(0.05, 0.0, abs(fbm(q * 3.2 + w * 1.5 + 5.0, 6)));
  a = sea * (0.16 + 0.55 * skin * skin + seams * 0.5) + (1.0 - sea) * (veins * hotspot * 0.95 + seams * hotspot * 0.4);
  height = mix(height + seams * -0.012, shore - 0.015 + small.x * 0.012, sea);
  vec2 pits = craters(d);
  height += pits.x * (1.0 - sea);
  height += fbm(d * 60.0 + offset, 5) * 0.012 * (1.0 - sea * 0.7);
  a = clamp(a, 0.0, 1.0);
  b = sea;`,
  ice: `
  vec3 q = d * 1.25 + offset;
  vec3 w = warp3(q, 4);
  float land = fbm(q + w * 0.6, 8);
  height = 0.5 + land * 0.24;
  // Long double ridges, where the shell cracked and froze again and again.
  float cracks = 0.0;
  float stain = 0.0;
  float freq = 1.1;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float line = noise(d * freq + w * (0.32 + 0.05 * fi) + offset * 0.37 + fi * 13.7)
      + 0.05 * fbm(d * freq * 9.0 + fi, 4);
    float width = 0.016 + 0.004 * fi;
    float x = abs(line) / width;
    float part = smoothstep(-0.35, 0.3, noise(d * 2.3 + fi * 7.0));
    cracks += (exp(-(x - 1.0) * (x - 1.0) * 3.0) - 1.1 * exp(-x * x * 7.0)) * part / (1.0 + fi * 0.3);
    stain += exp(-x * x * 0.09) * part / (1.0 + fi * 0.25);
    freq *= 1.55;
  }
  height += cracks * 0.032;
  // Fields of tilted floes.
  vec4 floe = cells(d * 15.0 + offset + w * 1.4);
  float chaos = smoothstep(0.08, 0.3, fbm(q * 1.7 + 30.0, 5));
  height += chaos * (floe.z * 0.05 - smoothstep(0.1, 0.0, floe.y - floe.x) * 0.06);
  vec2 pits = craters(d);
  height += pits.x * 0.55;
  height += fbm(d * 50.0 + offset, 5) * 0.01;
  a = clamp(stain * 0.6, 0.0, 1.0);
  b = clamp(chaos * (0.35 + 0.65 * floe.w) + max(-cracks, 0.0) * 0.8 - land * 0.6, 0.0, 1.0);`,
  ocean: `
  vec3 q = d * 1.15 + offset;
  vec3 w = warp3(q * 1.1, 5);
  float land = fbm(q + w * 0.75, 10);
  float belts = ridged(q * 1.7 + w * 0.9 + 21.0, 9);
  float mountains = belts * smoothstep(0.02, 0.32, land + 0.1) * smoothstep(0.35, 0.8, belts);
  height = 0.5 + land * 0.42 + mountains * 0.27;
  height += ridged(d * 24.0 + offset + w, 6) * 0.02 * smoothstep(0.0, 0.05, height - seaLevel);
  // Rivers cut thin valleys into the land.
  float river = abs(fbm(q * 3.4 + w * 1.3 + 9.0, 7));
  float above = smoothstep(0.0, 0.05, height - seaLevel);
  height -= smoothstep(0.03, 0.0, river) * 0.022 * above;
  a = clamp(fbm(q * 1.3 + w * 0.5 - 14.0, 6) * 0.9 + 0.5, 0.0, 1.0);
  b = clamp(smoothstep(0.03, 0.0, river) * above * 0.8 + mountains, 0.0, 1.0);`,
  gasGiant: `
  // Jets blow along the latitudes and tear the clouds between them into curls.
  vec3 p = d;
  float lat = d.y;
  for (int i = 0; i < 9; i++) {
    // A few long-lived storms turn everything around them.
    vec3 h = hash3(ivec3(i, 7, 3) + ivec3(offset * 10.0));
    vec3 k = hash3(ivec3(i, 19, 5) + ivec3(offset * 10.0));
    float y = (h.x * 2.0 - 1.0) * 0.72;
    float phi = h.y * 6.2831853;
    vec3 eye = vec3(cos(phi) * sqrt(1.0 - y * y), y, sin(phi) * sqrt(1.0 - y * y));
    float size = i == 0 ? 0.17 : mix(0.035, 0.1, k.x * k.x);
    vec3 r = d - eye;
    r.y *= 1.7;
    float x = length(r) / size;
    float turn = exp(-x * x * 1.1) * (y > 0.0 ? 1.0 : -1.0) * (3.6 + 2.0 * k.y);
    vec3 axis = eye;
    p = mix(p, p * cos(turn) + cross(axis, p) * sin(turn) + axis * dot(axis, p) * (1.0 - cos(turn)), step(x, 3.5));
    float core = exp(-x * x * 1.6);
    b = max(b, core * (0.55 + 0.45 * k.z));
  }
  vec3 stretched = vec3(p.x, p.y * 3.2, p.z);
  float shear = 0.0;
  float freq = 1.7;
  float size = 0.055;
  vec3 s = stretched + offset;
  for (int i = 0; i < 6; i++) {
    vec3 e = vec3(noise(s * freq + 3.1), noise(s * freq + 41.7), noise(s * freq - 17.9));
    s += e * size * vec3(2.6, 1.0, 2.6);
    shear += e.y * size;
    freq *= 1.95;
    size *= 0.62;
  }
  float y = p.y + shear * 0.85;
  float bands = noise(vec3(y * 5.2, offset.x, 1.0)) * 1.25 + noise(vec3(y * 13.0, offset.y, 7.0)) * 0.85
    + noise(vec3(y * 33.0, offset.z, 3.0)) * 0.34;
  float wisps = fbm(vec3(s.x * 3.0, s.y * 11.0, s.z * 3.0), 6);
  float fine = fbm(vec3(s.x * 9.0, s.y * 34.0, s.z * 9.0), 5);
  a = clamp(0.5 + bands * 0.62 + wisps * 0.24 + fine * 0.12, 0.0, 1.0);
  b = clamp(b + smoothstep(0.12, 0.42, noise(vec3(y * 7.0, 4.0, offset.x)) + wisps * 0.2) * 0.75, 0.0, 1.0);
  height = 0.5 + wisps * 0.2 + fine * 0.12 + b * 0.12;`,
  toxic: `
  vec3 q = d * 1.3 + offset;
  vec3 w = warp3(q, 4);
  float land = fbm(q + w * 1.4, 8);
  height = 0.5 + land * 0.34;
  // Pores and tendons, as if the crust had grown instead of cooled.
  vec4 pore = cells(d * 13.0 + offset + w * 1.8);
  vec4 fine = cells(d * 41.0 + offset + w * 2.6);
  float tendon = ridged(q * 2.4 + w * 2.6, 7);
  float shore = seaLevel + fbm(d * 16.0 + offset, 5) * 0.025;
  float lake = smoothstep(shore + 0.012, shore - 0.02, height);
  float grown = 1.0 - lake;
  height += grown * (tendon * 0.09 - smoothstep(0.42, 0.1, pore.x) * 0.055 - smoothstep(0.4, 0.1, fine.x) * 0.018);
  height = mix(height, shore - 0.01, lake);
  a = lake;
  b = clamp(tendon * 0.8 * grown + smoothstep(0.35, 0.15, pore.x) * 0.5 * grown, 0.0, 1.0);`,
  crystal: `
  vec3 q = d * 1.4 + offset;
  vec3 w = warp3(q, 4);
  float land = fbm(q + w * 0.7, 8);
  height = 0.42 + land * 0.26;
  // Shards: every cell is a flat facet with a tilt of its own.
  float field = smoothstep(-0.12, 0.2, fbm(q * 1.5 + 11.0, 5));
  float sum = 0.0;
  float edge = 1.0;
  float tone = 0.0;
  float freq = 7.0;
  float size = 0.17;
  for (int i = 0; i < 3; i++) {
    vec4 cell = cells(d * freq + offset + w * 0.35);
    vec3 tilt = hash3(ivec3(cell.zw * 4096.0, i)) - 0.5;
    float facet = cell.z * 0.75 + dot(d * freq, tilt) * 0.0 + (0.6 - cell.x) * (0.5 + tilt.x);
    sum += facet * size;
    edge = min(edge, smoothstep(0.0, 0.1, cell.y - cell.x) + float(i) * 0.25);
    tone += cell.w * size;
    freq *= 2.6;
    size *= 0.42;
  }
  height += sum * field;
  height += craters(d).x * (1.0 - field);
  height += fbm(d * 46.0 + offset, 5) * 0.012 * (1.0 - field);
  a = clamp((1.0 - edge) * field, 0.0, 1.0);
  b = clamp(field * (0.35 + tone * 2.4), 0.0, 1.0);`,
};

export function heightFragment(kind: PlanetKind): string {
  return `${HEIGHT_HEAD}
void main() {
  vec3 d = normalize(vDirection);
  float height = 0.5;
  float a = 0.0;
  float b = 0.0;
  ${HEIGHT_BODY[kind]}
  gl_FragColor = vec4(splitHeight(clamp(height, 0.0, 0.999)), a, b);
}`;
}

const SURFACE_HEAD = `
${NOISE_GLSL}
varying vec3 vDirection;
uniform samplerCube heightMap;
uniform vec3 offset;
uniform vec3 low;
uniform vec3 mid;
uniform vec3 high;
uniform vec3 accent;
uniform float seaLevel;
uniform float texel;
uniform float relief;

float heightAt(vec3 d, float level) {
  vec2 h = textureLod(heightMap, d, level).xy;
  return h.x + h.y;
}
`;

/** Sets `color` (linear) and `roughness`; knows h, a, b, d, slope, cavity and latitude. */
const COLOR_BODY: Readonly<Record<PlanetKind, string>> = {
  rocky: `
  float grain = fbm(d * 30.0 + offset, 6);
  color = mix(low, mid, smoothstep(0.3, 0.52, h + grain * 0.1));
  color = mix(color, high, smoothstep(0.55, 0.78, h + grain * 0.12) * 0.75);
  color = mix(color, accent, smoothstep(0.0, 0.4, fbm(d * 2.4 - offset, 6)) * 0.42 * (1.0 - a));
  color = mix(color, low * 1.15, a * 0.72);
  color = mix(color, high * 1.25, clamp(b, 0.0, 1.0) * 0.55);
  color = mix(color, high, smoothstep(0.25, 0.7, slope) * 0.35);
  roughness = 0.94;`,
  desert: `
  float grain = fbm(d * 26.0 + offset, 6);
  color = mix(low, mid, smoothstep(0.24, 0.5, h + grain * 0.06));
  color = mix(color, high, smoothstep(0.56, 0.8, h + grain * 0.1));
  // Bands of old sediment show on steep ground.
  float strata = 0.5 + 0.5 * sin(h * 150.0 + grain * 5.0);
  color = mix(color, mix(accent, high, strata), smoothstep(0.12, 0.5, slope) * 0.6);
  color = mix(color, mix(mid, high, 0.55) * 1.05, b * 0.55);
  color = mix(color, accent, smoothstep(0.1, 0.45, fbm(d * 3.1 + offset * 2.0, 6)) * 0.5);
  float pole = smoothstep(0.86, 0.95, latitude + grain * 0.12);
  color = mix(color, vec3(0.78, 0.74, 0.7), pole * 0.85);
  roughness = 0.92;`,
  lava: `
  float grain = fbm(d * 34.0 + offset, 6);
  color = mix(low, mid, smoothstep(0.32, 0.56, h + grain * 0.12));
  color = mix(color, high, smoothstep(0.6, 0.85, h + grain * 0.15) * 0.7);
  color = mix(color, accent, smoothstep(0.02, 0.4, fbm(d * 3.6 - offset, 6)) * 0.5 * (1.0 - b));
  color *= 1.0 - 0.6 * a;
  roughness = mix(0.88, 0.62, b);`,
  ice: `
  float grain = fbm(d * 22.0 + offset, 6);
  color = mix(mid, high, smoothstep(0.38, 0.6, h + grain * 0.12));
  color = mix(color, low, smoothstep(0.25, 0.85, b) * 0.72);
  color = mix(color, accent, a * (0.55 + 0.35 * grain));
  float snow = smoothstep(0.55, 0.8, latitude + grain * 0.3) * smoothstep(0.35, 0.1, slope);
  color = mix(color, high * 1.05, snow * 0.7);
  roughness = mix(0.42, 0.8, clamp(snow + a * 0.6 + grain * 0.4, 0.0, 1.0));`,
  ocean: `
  float grain = fbm(d * 28.0 + offset, 6);
  float up = max(h - seaLevel, 0.0);
  // Climate: rain at the equator, dry belts beside it, cold towards the poles.
  float warmth = 1.0 - latitude * latitude * 1.25 - up * 2.4 + grain * 0.12;
  float dry = exp(-pow((latitude - 0.42) * 4.6, 2.0));
  float rain = clamp(a * 1.25 - dry * 0.55 + (1.0 - latitude) * 0.18 + grain * 0.22, 0.0, 1.0);
  vec3 forest = mid;
  vec3 steppe = mix(mid * 1.9, high, 0.45);
  vec3 sand = high * vec3(1.35, 1.2, 1.02);
  color = mix(sand, steppe, smoothstep(0.22, 0.42, rain));
  color = mix(color, forest, smoothstep(0.42, 0.62, rain));
  color = mix(color, mix(high, vec3(0.19, 0.18, 0.17), 0.65), smoothstep(0.16, 0.42, slope + up * 0.5));
  color = mix(color, vec3(0.17, 0.16, 0.12), smoothstep(0.32, 0.16, warmth) * 0.7);
  float snow = smoothstep(0.12, 0.02, warmth + slope * 0.12);
  color = mix(color, vec3(0.82, 0.86, 0.9), snow);
  roughness = mix(0.92, 0.6, snow);
  // Water: pale over the shelf, dark over the deep.
  float depth = seaLevel - h;
  liquid = smoothstep(-0.0015, 0.0015, depth);
  vec3 water = mix(accent, low, smoothstep(0.0, 0.07, depth + grain * 0.012));
  water = mix(water, low * 0.6, smoothstep(0.08, 0.3, depth));
  float floes = smoothstep(0.15, 0.02, 1.0 - latitude * latitude * 1.18 + fbm(d * 11.0 + offset, 7) * 0.32);
  color = mix(color, mix(water, vec3(0.72, 0.8, 0.86), floes), liquid);
  roughness = mix(roughness, mix(0.17, 0.65, floes), liquid);
  liquid *= 1.0 - floes;
  // People settle on warm coasts and along rivers.
  float coast = exp(-up * 34.0) + b * 0.45;
  // A few large cities, a scatter of towns, and thin roads between them.
  float people = fbm(d * 5.5 - offset, 6) + coast * 0.2;
  float towns = 0.22 * smoothstep(0.05, 0.4, people) + 0.95 * pow(smoothstep(0.12, 0.62, people), 2.0);
  float blocks = smoothstep(0.3, 0.8, noise(d * 260.0) + noise(d * 110.0) * 0.7 + 0.22);
  float net = smoothstep(0.035, 0.0, abs(noise(d * 34.0 + offset))) * 0.4 * smoothstep(0.2, 0.5, people);
  glow = towns * (1.0 - liquid) * (1.0 - snow) * smoothstep(0.1, 0.4, warmth) * clamp(blocks + net, 0.0, 1.0);`,
  gasGiant: `
  color = mix(low, mid, smoothstep(0.08, 0.45, a));
  color = mix(color, high, smoothstep(0.48, 0.86, a));
  color = mix(color, accent, b * 0.72);
  // The poles lose their bands in a haze of their own.
  float pole = smoothstep(0.72, 0.97, latitude + fbm(d * 6.0 + offset, 4) * 0.12);
  color = mix(color, mix(low, accent, 0.5), pole * 0.6);
  color *= 0.86 + 0.28 * (h - 0.35);
  roughness = 1.0;`,
  toxic: `
  float grain = fbm(d * 24.0 + offset, 6);
  color = mix(low, mid, smoothstep(0.42, 0.62, h + grain * 0.1));
  color = mix(color, high, smoothstep(0.6, 0.82, h + grain * 0.14));
  color = mix(color, accent * 1.6, smoothstep(0.35, 0.95, b + grain * 0.35) * 0.6);
  vec3 acid = mix(low * 1.4, mid * vec3(0.55, 1.35, 0.5), 0.5 + 0.5 * fbm(d * 8.0 + offset, 5));
  color = mix(color, acid, a);
  liquid = a;
  roughness = mix(0.72, 0.16, a);
  float shore = smoothstep(0.0, 0.35, a) * smoothstep(1.0, 0.6, a);
  float bloom = smoothstep(0.5, 0.78, fbm(d * 10.0 - offset, 6) * 0.5 + 0.5);
  float spores = smoothstep(0.55, 0.95, noise(d * 170.0) + 0.45) * smoothstep(0.1, 0.4, fbm(d * 6.0 + offset, 4));
  glow = clamp(shore * 0.8 + a * bloom * 0.75 + spores * (1.0 - a), 0.0, 1.0);`,
  crystal: `
  float grain = fbm(d * 24.0 + offset, 6);
  color = mix(low, mid, smoothstep(0.32, 0.55, h + grain * 0.1));
  color = mix(color, high, smoothstep(0.25, 0.95, b));
  color = mix(color, accent, smoothstep(0.05, 0.4, fbm(d * 2.8 - offset, 6)) * 0.45);
  roughness = mix(0.85, 0.36, smoothstep(0.15, 0.45, b));
  float zone = smoothstep(0.35, 0.75, fbm(d * 3.4 + offset * 3.0, 5) * 0.5 + 0.5);
  glow = a * zone;`,
};

const CLOUD_BODY: Readonly<Partial<Record<PlanetKind, string>>> = {
  ocean: `
  // One to three storms per planet. Everything about them fades out smoothly: any cut in the
  // wind field would tear the clouds along it.
  vec3 p = d;
  float storm = 0.0;
  float calm = 0.0;
  int storms = 1 + int(hash3(ivec3(offset * 10.0)).x * 2.99);
  for (int i = 0; i < 3; i++) {
    if (i >= storms) break;
    vec3 h = hash3(ivec3(i, 3, 11) + ivec3(offset * 10.0));
    vec3 k = hash3(ivec3(i, 23, 1) + ivec3(offset * 10.0));
    float side = (i == 1) != (h.x > 0.5) ? 1.0 : -1.0;
    float y = side * mix(0.26, 0.62, h.z);
    float phi = (h.y * 0.6 + float(i)) * 2.0943951;
    vec3 eye = vec3(cos(phi) * sqrt(1.0 - y * y), y, sin(phi) * sqrt(1.0 - y * y));
    float reach = mix(0.11, 0.21, k.x);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), eye));
    vec3 north = cross(eye, east);
    // Storms are never round: they lean and are drawn out along their path.
    vec2 q = vec2(dot(d, east) * mix(0.82, 1.0, k.y), dot(d, north)) / reach;
    float lean = k.z * 3.0;
    q = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q;
    q += 0.16 * vec2(fbm(d * 9.0 + offset, 4), fbm(d * 9.0 - offset, 4));
    float x = length(q) + (dot(d, eye) < 0.0 ? 20.0 : 0.0);
    float body = exp(-x * x * 0.62);
    // Less than half a turn of wind-up. More would draw rings instead of a spiral.
    float turn = -side * 2.5 * exp(-x * x * 0.85);
    p = p * cos(turn) + cross(eye, p) * sin(turn) + eye * dot(eye, p) * (1.0 - cos(turn));
    // Two arms along a logarithmic spiral, broken up and frayed by noise.
    float angle = atan(q.y, q.x);
    float phase = 2.0 * (angle + side * 1.9 * log(x + 0.05)) + k.y * 6.28 + 2.2 * fbm(p * 7.0 + offset, 5);
    float arms = 0.5 + 0.5 * cos(phase);
    arms = mix(arms, 1.0, exp(-x * x * 9.0));
    float dense = arms * smoothstep(2.1, 0.25, x) * (0.75 + 0.9 * fbm(p * 13.0 - offset, 6));
    // The eye: a small dark hole with soft edges.
    dense *= 1.0 - 0.9 * exp(-x * x * 700.0 * mix(0.6, 1.6, k.z));
    storm = max(storm, dense * smoothstep(0.0, 0.5, body * 2.0));
    // Sinking air around a storm keeps the sky clear there.
    calm = max(calm, exp(-(x - 1.9) * (x - 1.9) * 2.2));
  }
  // Wind blows along the latitudes, so weather is longer than it is tall.
  vec3 s = vec3(p.x, p.y * 1.55, p.z) * 1.7 + offset;
  vec3 v = warp3(s * 1.1, 5);
  vec3 u = s + v * 0.85;
  float wide = fbm(u, 9);
  // Fronts: long feathered bands, drawn out by a second, finer wind.
  vec3 f = vec3(u.x, u.y * 1.7, u.z) * 1.9 + warp3(s * 3.1 + v, 4) * 0.55;
  float fronts = ridged(f, 8) - 0.52;
  // Small heaps of cloud, mostly over the warm belt.
  float heaps = fbm(d * 17.0 + v * 2.0 + offset, 7);
  float lat = latitude + 0.13 * wide;
  float belts = 0.17 * exp(-lat * lat * 60.0) - 0.15 * exp(-pow((lat - 0.36) * 5.0, 2.0))
    + 0.11 * exp(-pow((lat - 0.72) * 4.6, 2.0));
  float cover = belts + wide * 0.62 + fronts * (0.26 + 0.3 * smoothstep(-0.1, 0.3, wide))
    + heaps * (0.2 + 0.24 * exp(-lat * lat * 26.0));
  cover -= calm * 0.12;
  cloud = 0.47 + cover * 1.35;
  cloud = mix(cloud, 0.36 + storm * 0.95, clamp(storm * 1.6, 0.0, 1.0) * 0.8);`,
  toxic: `
  vec3 s = vec3(d.x, d.y * 2.6, d.z) * 1.5 + offset;
  vec3 v = warp3(s, 5);
  cloud = 0.5 + 1.3 * (fbm(s + v * 1.7, 9) + 0.35 * fbm(s * 3.0 + v * 3.0, 6));`,
  desert: `
  vec3 s = vec3(d.x, d.y * 2.2, d.z) * 1.4 + offset;
  vec3 v = warp3(s, 4);
  cloud = 0.5 + 1.4 * fbm(s + v * 1.3, 8);`,
  lava: `
  vec3 s = d * 1.8 + offset;
  vec3 v = warp3(s, 4);
  cloud = 0.5 + 1.4 * fbm(s + v * 1.5, 8);`,
  ice: `
  vec3 s = vec3(d.x, d.y * 1.8, d.z) * 1.6 + offset;
  vec3 v = warp3(s, 4);
  cloud = 0.5 + 1.4 * fbm(s + v * 1.2, 8);`,
};

/** `output` picks which of the three surface maps the shader writes. */
export function surfaceFragment(kind: PlanetKind, output: 'color' | 'slopes' | 'extra'): string {
  const needsColor = output !== 'slopes';
  return `${SURFACE_HEAD}
void main() {
  vec3 d = normalize(vDirection);
  vec4 raw = textureLod(heightMap, d, 0.0);
  float h = raw.x + raw.y;
  vec3 east = normalize(cross(abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), d));
  vec3 north = cross(d, east);
  float du = heightAt(normalize(d + east * texel), 0.0) - heightAt(normalize(d - east * texel), 0.0);
  float dv = heightAt(normalize(d + north * texel), 0.0) - heightAt(normalize(d - north * texel), 0.0);
  // Metres of climb per metre of ground, exaggerated: true slopes at this scale look flat.
  vec3 gradient = (east * du + north * dv) * relief * 3.4 / (2.0 * texel);
  ${
    output === 'slopes'
      ? 'gl_FragColor = vec4(gradient * 0.25 + 128.0 / 255.0, h);'
      : `
  float a = raw.z;
  float b = raw.w;
  float slope = length(gradient);
  float latitude = abs(d.y);
  // Hollows are lower than their surroundings at several scales.
  float cavity = (h - heightAt(d, 2.0)) * 3.0 + (h - heightAt(d, 4.0)) * 2.4 + (h - heightAt(d, 6.0)) * 1.5;
  float open = clamp(0.72 + cavity * 4.5, 0.0, 1.0);
  vec3 color = mid;
  float roughness = 0.9;
  float liquid = 0.0;
  float glow = ${kind === 'lava' ? 'a' : '0.0'};
  float cloud = 0.0;
  ${needsColor ? COLOR_BODY[kind] : ''}`
  }
  ${output === 'color' ? 'gl_FragColor = vec4(sqrt(clamp(color * mix(0.55, 1.12, open), 0.0, 1.0)), roughness);' : ''}
  ${
    output === 'extra'
      ? `${CLOUD_BODY[kind] ?? ''}
  gl_FragColor = vec4(glow, liquid, open, cloud);`
      : ''
  }
}`;
}
