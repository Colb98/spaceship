import { NOISE_GLSL } from './noise';

/** Spots on one star at most, and the size of the arrays in the shader. */
export const SPOT_COUNT = 18;

/**
 * Surface of a star, baked once into a cube. The channels, each from 0 to 1:
 *   r  the network: fine threads that follow the magnetic field and swirl around the spots
 *   g  convection cells
 *   b  darkness of the spots: 0.5 in the penumbra, 1 in the umbra
 *   a  bright regions around the spots, where loops and flames stand
 */
export const STAR_BAKE = `
${NOISE_GLSL}
varying vec3 vDirection;
/** direction of a spot and its angular radius; 0 ends the list */
uniform vec4 spots[${String(SPOT_COUNT)}];
/** cells per radius, softness of the cells from 0 to 1, threads per radius, seed */
uniform vec4 look;

/**
 * Where the threads run at \`p\`: around the spots they are drawn in with a twist. w is the
 * strength of the field: 0 where the star is quiet.
 */
vec4 fieldAt(vec3 p) {
  vec3 q = p * 2.1 + look.w;
  vec3 field = cross(p, vec3(noise(q), noise(q + 17.3), noise(q + 41.9))) * 1.5;
  float strength = 0.0;
  for (int i = 0; i < ${String(SPOT_COUNT)}; i++) {
    float size = spots[i].w;
    if (size <= 0.0) break;
    vec3 to = spots[i].xyz - p * dot(spots[i].xyz, p);
    float d = length(to);
    float near = exp(-d * d / (size * size * 7.0));
    vec3 in3 = to / max(d, 1e-4);
    float turn = i % 2 == 0 ? 0.55 : -0.55;
    field += (in3 + cross(p, in3) * turn) * near * 2.4;
    strength = max(strength, near);
  }
  return vec4(field, strength);
}
/** Rounded cells: bright in the middle, falling off towards lanes without a hard line. */
float granules(vec3 p, float soft) {
  p += 0.38 * vec3(noise(p * 0.7), noise(p * 0.7 + 9.1), noise(p * 0.7 + 27.7));
  vec3 i = floor(p);
  vec3 f = p - i;
  float a = 9.0;
  float b = 9.0;
  float sum = 0.0;
  float tone = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        ivec3 o = ivec3(x, y, z);
        vec3 h = hash3(ivec3(i) + o);
        vec3 r = vec3(o) + h - f;
        float d = length(r);
        float w = exp(-d * 9.0);
        sum += w;
        tone += w * h.x;
        if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
      }
  float lanes = smoothstep(0.02, 0.34, b - a);
  float dome = smoothstep(0.85, 0.1, -log(sum) / 9.0);
  return mix(lanes * (0.55 + 0.45 * dome), dome, soft) * (0.72 + 0.56 * tone / sum);
}
void main() {
  vec3 n = normalize(vDirection);
  // Threads: noise smeared along the field, forwards and backwards. Long and combed around the
  // spots, short and in all directions where the star is quiet.
  float pull = fieldAt(n).w;
  float patch2 = smoothstep(-0.2, 0.45, noise(n * 3.1 + look.w * 1.7) + 0.4 * noise(n * 8.3));
  float combed = max(pull, patch2 * 0.45);
  float threads = noise(n * look.z);
  float hairs = noise(n * look.z * 2.3 + 5.0);
  float pace = mix(0.0024, 0.0072, combed);
  for (int side = 0; side < 2; side++) {
    vec3 p = n;
    for (int i = 0; i < 7; i++) {
      vec3 field = fieldAt(p).xyz + 0.9 * vec3(noise(p * 13.0), noise(p * 13.0 + 7.7), noise(p * 13.0 + 21.1));
      field -= p * dot(field, p);
      p = normalize(p + field / (length(field) + 0.25) * (side == 0 ? pace : -pace));
      threads += noise(p * look.z);
      hairs += noise(p * look.z * 2.3 + 5.0);
    }
  }
  threads = (threads / 15.0 * 2.6 + hairs / 15.0 * 1.7) * mix(0.5, 1.15, combed);
  // Large currents gather the glowing gas along their borders, in a loose and broken net.
  vec3 curled = n + 0.09 * warp3(n * 5.0 + look.w, 3);
  float net = ridged(curled * 8.5 + look.w, 4);
  float mottle = fbm(curled * 3.6 + look.w, 5);
  // Long dark clouds that hang above the surface.
  float seam = abs(noise(curled * 2.3 + 31.0 + look.w) + 0.16 * noise(curled * 19.0));
  float cloud = smoothstep(0.035, 0.006, seam) * smoothstep(0.02, 0.3, noise(n * 2.9 + 53.0));
  float network = 0.44 + threads * 0.7 + (net - 0.32) * 0.42 + mottle * 0.42 - cloud * 0.42;

  float cell = granules(n * look.x + look.w, look.y) * 0.72
    + granules(n * look.x * 2.35 + 3.7, look.y * 0.5) * 0.36 - 0.04;

  float dark = 0.0;
  float plage = 0.0;
  for (int i = 0; i < ${String(SPOT_COUNT)}; i++) {
    float size = spots[i].w;
    if (size <= 0.0) break;
    vec3 c = spots[i].xyz;
    vec3 to = n - c;
    float d = length(to) / size;
    if (d > 7.0) continue;
    vec3 seed = c * 40.0;
    // No spot is round, and most have broken into pieces.
    float bent = d * (1.0 + 0.55 * noise(n / size * 0.55 + seed) + 0.3 * noise(n / size * 1.7 + seed));
    vec3 u = normalize(cross(c, abs(c.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 v = cross(c, u);
    vec2 flat2 = vec2(dot(to, u), dot(to, v));
    float angle = atan(flat2.y, flat2.x) + d * 0.3;
    vec2 around = vec2(cos(angle), sin(angle));
    // The penumbra is made of fine bright and dark threads that point outwards.
    float ray = noise(vec3(around * 9.0, d * 0.9) + seed) + 0.6 * noise(vec3(around * 21.0, d * 1.3) + seed);
    float umbra = smoothstep(0.5, 0.36, bent + ray * 0.05);
    float penumbra = smoothstep(1.02, 0.86, bent + ray * 0.2) * (0.42 + 0.3 * ray);
    dark = max(dark, max(umbra, clamp(penumbra, 0.0, 0.72)));
    float reach = exp(-pow(d / 2.7, 2.0));
    float torn = smoothstep(-0.25, 0.5, noise(n * 11.0 + seed) + 0.7 * noise(n * 27.0 + seed) + threads * 0.7);
    plage = max(plage, reach * torn);
  }
  gl_FragColor = clamp(vec4(network, cell, dark, plage), 0.0, 1.0);
}`;

const FACING = `
precision highp float;
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 eye;
`;

export const STAR_VERTEX = `
${FACING}
attribute vec3 position;
uniform vec3 up;
uniform float extent;
varying vec3 vWorld;
varying vec2 vPlane;
void main() {
  vPlane = position.xy;
  // Faces the eye, not the picture plane: the disc stays round at the edge of the view.
  vec3 toEye = normalize(eye - center);
  vec3 side = normalize(cross(up, toEye));
  vec3 rise = cross(toEye, side);
  vWorld = center + (side * position.x + rise * position.y) * extent;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

/** Colour of glowing gas: what is cooler keeps the colour of the star, what is hot turns white. */
const TONE = `
vec3 toneOf(vec3 color, float heat) {
  // Never as deep as pure red: that colour belongs to the warnings.
  float deepest = min(3.7, -2.1 / log(min(color.g, 0.9)));
  return pow(max(color, 0.012), vec3(mix(deepest, 0.7, clamp(heat * 0.62, 0.0, 1.0)))) * heat * heat;
}`;

export const STAR_FRAGMENT = `
precision highp float;
precision highp int;
precision highp samplerCube;
${NOISE_GLSL}
${TONE}
uniform vec3 center;
uniform vec3 eye;
uniform vec3 color;
/** brightness of the disc, of the corona, of the beams, and seconds */
uniform vec4 light;
/** contrast of the cells, of the threads, darkness of the spots, strength of the bright regions */
uniform vec4 surface;
/** limb darkening, height of the flames, spicules, streamers */
uniform vec4 rim;
uniform float radius;
/** Turns directions in space into directions on the star. */
uniform mat3 spin;
uniform samplerCube surfaceMap;
varying vec3 vWorld;
varying vec2 vPlane;

vec3 turnedBy(vec3 v, float angle) {
  const vec3 axis = vec3(0.48, 0.6, 0.64);
  float c = cos(angle);
  return v * c + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - c);
}

/** Brightness of the surface, 1 on average. \`px\` is the width of a pixel in radii. */
float heatOf(vec3 m, float mu, float px, out float dark, out float plage) {
  float time = light.w;
  vec4 map = texture(surfaceMap, m);
  // Slow currents below the surface carry everything along.
  vec4 deep = textureLod(surfaceMap, m.yzx, 5.0);
  vec3 sway = cross(m, vec3(deep.r, deep.g, deep.a + deep.r) - vec3(0.5, 0.45, 0.6));
  // A cell lives for a few minutes, then others take its place. Two generations overlap.
  float age = time / 26.0;
  float share = abs(fract(age) * 2.0 - 1.0);
  float a = texture(surfaceMap, turnedBy(m, floor(age) * 2.4) + sway * (fract(age) - 0.5) * 0.09).g;
  float b = texture(surfaceMap, turnedBy(m, floor(age + 0.5) * 2.4 + 1.2)
    + sway * (fract(age + 0.5) - 0.5) * 0.09).g;
  float cell = mix(a, b, share) - 0.47;
  cell /= sqrt(share * share + (1.0 - share) * (1.0 - share));
  float slow = time / 40.0;
  float drift = abs(fract(slow) * 2.0 - 1.0);
  float thread = mix(texture(surfaceMap, m + sway * (fract(slow) - 0.5) * 0.045).r,
    texture(surfaceMap, m + sway * (fract(slow + 0.5) - 0.5) * 0.045).r, drift) - 0.5;
  dark = map.b * surface.z;
  plage = map.a * surface.w;
  // Closer than anybody should come, the map runs out of detail: go on with fresh cells.
  if (px < 0.0016) {
    float close = smoothstep(0.0016, 0.0007, px);
    vec4 small = cells(m * 210.0 + sway * 3.0 + vec3(0.0, time * 0.05, 0.0));
    cell += (smoothstep(-0.1, 0.7, small.y - small.x) - 0.5) * 0.45 * close;
    thread += noise(m * 160.0 + time * 0.03) * 0.25 * close;
  }
  float heat = 1.0 + cell * surface.x * (0.35 + 0.65 * mu) + thread * surface.y;
  // Seen from the side the bright regions stand out most.
  heat += plage * (0.3 + 0.35 * (1.0 - mu)) * (1.0 + thread * 1.6);
  return max(heat, 0.0) * (1.0 - 0.93 * smoothstep(0.0, 1.0, dark));
}

void main() {
  float time = light.w;
  vec3 ray = normalize(vWorld - eye);
  vec3 oc = eye - center;
  float b = dot(oc, ray);
  vec3 closest = oc + ray * -b;
  float miss = length(closest) / radius;
  float px = max(fwidth(miss), 1e-5);
  // The limb is a lawn of glowing gas, not the edge of a ball.
  float inside = 1.0 - smoothstep(1.0 - px, 1.0 + px + 0.004 * rim.z, miss);

  vec3 disc = vec3(0.0);
  if (inside > 0.0) {
    float depth = sqrt(max(radius * radius - dot(closest, closest), 0.0));
    vec3 n = normalize(closest - ray * depth);
    float mu = max(dot(n, -ray), 0.0);
    float dark;
    float plage;
    float heat = heatOf(spin * n, mu, px, dark, plage);
    // The limb shows higher, cooler layers: darker and deeper in colour.
    float limb = 1.0 - rim.x * (1.0 - pow(mu, 0.72));
    disc = toneOf(color, heat * limb) * light.x;
    // The thin layer of glowing gas above the surface, seen edge on.
    disc += toneOf(color, 0.95) * light.x * (0.75 * exp(-mu * 11.0) + 0.22 * exp(-mu * 3.2)) * rim.z;
  }

  float r = max(miss, 1.0);
  vec3 dir = closest / max(length(closest), 1e-4);
  vec3 body = spin * dir;
  float fade = 1.0 - smoothstep(0.35, 0.98, length(vPlane));
  vec3 air = pow(max(color, 0.02), vec3(1.1));
  vec3 corona = vec3(0.0);
  if (inside < 1.0) {
    float high = r - 1.0;
    // Streamers: broad at the foot, drawn out to thin rays, bent a little by the wind.
    vec3 lean = body + warp3(body * 1.6 + vec3(0.0, time * 0.004, 0.0), 2) * (0.16 + 0.1 * min(high, 2.0));
    float broad = noise(lean * 2.3) + 0.5 * noise(lean * 5.1 + 3.0);
    float fine = noise(lean * 13.0 + vec3(0.0, 0.0, high * 0.7 - time * 0.01)) * 0.6
      + noise(lean * 31.0 + 7.0) * 0.4;
    float wisps = fbm(vec3(lean * 5.0) + body * high * 1.5 - vec3(0.0, time * 0.012, 0.0), 3);
    float stream = smoothstep(-0.35, 0.75, broad);
    float rays = mix(1.0, (0.3 + 1.7 * stream * stream) * (1.0 + 0.75 * fine) * (1.0 + 0.5 * wisps), rim.w);
    float inner = 0.5 * exp(-high * 12.0) + 0.3 * exp(-high * 3.4) * mix(1.0, rays, 0.7);
    float outer = 0.2 * rays / (r * r * r) + 0.022 / (r * r);
    corona = air * (inner + outer) * light.y * fade;
    // Everything below stands on the limb and is lost once it is thinner than a pixel.
    float seen = smoothstep(0.03, 0.006, px);
    if (high < 0.34 && rim.y > 0.0) {
      vec4 foot = textureLod(surfaceMap, body, 4.0);
      if (rim.z > 0.0) {
        // Spicules: a lawn of small jets, never two of the same height.
        float jet = noise(body * 88.0 + dir.yzx * high * 26.0 + vec3(0.0, time * 0.08, 0.0));
        float jet2 = noise(body * 190.0 + vec3(time * 0.11, 0.0, 0.0));
        float lawn = 0.011 + 0.017 * clamp(jet + 0.45, 0.0, 1.2) + 0.007 * jet2;
        float grass = smoothstep(lawn, lawn * 0.25, high) * smoothstep(0.012, 0.003, px);
        corona += toneOf(color, 0.7) * light.x * rim.z * (0.5 * grass + 0.5 * exp(-high * 95.0));
      }
      // Flames: curtains of cooler gas that hang in the field, torn into threads and arches.
      vec3 place = body * r;
      vec3 bend = warp3(place * 4.2 + vec3(0.0, time * 0.006, 0.0), 3);
      float where = smoothstep(0.02, 0.42, noise(body * 2.4 + 3.0) + 0.6 * noise(body * 6.3 + 11.0) + foot.a * 0.6);
      float top = rim.y * (0.1 + 0.9 * where) * (0.75 + 0.6 * bend.y);
      float thread = ridged(place * 11.0 + bend * 3.4 - body * time * 0.012, 4);
      float strand = ridged(place * 27.0 + bend * 7.0 + body * time * 0.02, 3);
      float sheet = smoothstep(top, top * 0.15, high) * where;
      float flame = sheet * (smoothstep(0.42, 0.95, thread) * 0.9 + smoothstep(0.5, 1.0, strand) * 0.5
        + 0.05) * smoothstep(0.0, 0.012, high + 0.006);
      corona += toneOf(color, 0.86) * light.x * flame * 1.5 * seen;
    }
  }

  // Beams of a pulsar, sweeping like a lighthouse.
  if (light.z > 0.0) {
    float turn = time * 0.55;
    vec3 axis = normalize(vec3(sin(turn) * 0.42, 1.0, cos(turn) * 0.42));
    float along = dot(dir, axis);
    float off = sqrt(max(1.0 - along * along, 0.0)) * r;
    // A narrow sheath around a hollow, brighter core: matter is thrown out in bunches.
    float width = 0.2 + 0.075 * r;
    float bunch = 0.72 + 0.55 * noise(vec3(dir * 5.0 + vec3(0.0, 0.0, r * 0.5 - time * 2.2)))
      + 0.35 * noise(vec3(dir * 17.0 + vec3(0.0, 0.0, r * 1.3 - time * 5.0)));
    float beam = (0.45 * exp(-off * off / (width * width)) + 0.75 * exp(-off * off / (width * width * 0.12)))
      * max(bunch, 0.1) / (1.0 + r * 0.32);
    corona += air * beam * light.z * fade;
  }
  gl_FragColor = vec4(mix(corona, disc, inside), inside);
}`;

/**
 * Loops of glowing gas that stand on the bright regions: thin bands along field lines, in space,
 * so the star hides those behind its limb.
 */
export const LOOP_VERTEX = `
${FACING}
/** place in radii of the star, before its turn */
attribute vec3 position;
/** direction of the band there */
attribute vec3 normal;
/** side of the band, way along the loop from 0 to 1 */
attribute vec2 uv;
/** strength, seed, speed of the gas, height of the loop in radii */
attribute vec4 trait;
uniform mat3 spinBack;
uniform float radius;
uniform float pixel;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vTrait;
varying float vThin;
void main() {
  vec3 p = center + spinBack * position * radius;
  vec3 along = spinBack * normal;
  vec3 toEye = eye - p;
  float far = length(toEye);
  float width = radius * (0.0018 + 0.0045 * trait.w) * (0.7 + 0.8 * sin(uv.y * 3.14159));
  float drawn = max(width, far * pixel * 0.75);
  vec3 side = normalize(cross(along, toEye) + vec3(1e-6));
  vWorld = p + side * uv.x * drawn * 2.0;
  vUv = uv;
  vTrait = trait;
  vThin = width / drawn;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const LOOP_FRAGMENT = `
precision highp float;
precision highp int;
${NOISE_GLSL}
${TONE}
uniform vec3 center;
uniform vec3 eye;
uniform vec3 color;
uniform float radius;
uniform float time;
uniform float brightness;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vTrait;
varying float vThin;
void main() {
  // Hidden behind the star, or in front of it?
  vec3 ray = normalize(vWorld - eye);
  vec3 oc = eye - center;
  float b = dot(oc, ray);
  float miss2 = dot(oc, oc) - b * b;
  float seen = 1.0;
  float over = 0.0;
  if (miss2 < radius * radius) {
    float front = -b - sqrt(radius * radius - miss2);
    seen = 1.0 - smoothstep(-0.004, 0.004, (distance(vWorld, eye) - front) / radius);
    over = seen;
  }
  float across = exp(-vUv.x * vUv.x * 4.0) - 0.018;
  // Gas rains down along the field in clumps.
  float run = vUv.y * (3.0 + 14.0 * vTrait.w) - time * vTrait.z;
  float clump = 0.55 + 0.9 * noise(vec3(run * 1.4, vTrait.y, 0.0)) + 0.7 * noise(vec3(run * 5.0, vTrait.y, 4.0));
  float life = 0.6 + 0.4 * sin(time * 0.07 * (1.0 + fract(vTrait.y)) + vTrait.y * 7.0);
  float foot = 0.42 + 1.1 * pow(abs(vUv.y * 2.0 - 1.0), 2.0);
  float power = across * max(clump, 0.08) * life * foot * vTrait.x * vThin * seen;
  // In front of the bright disc only a trace of them is left.
  power *= 1.0 - 0.9 * over;
  gl_FragColor = vec4(toneOf(color, 0.92) * power * brightness, 0.0);
}`;
