// GLSL of the compositor. Pictures are worked on as linear light with highlights above 1:
// `expand` opens the footage up and `compress` is its exact inverse, so footage that nothing
// touches leaves the compositor as it came in, while flashes and glows burn out like film.
// Places are measured in picture heights from the centre, y up; letters in cap heights, y down.

const COMMON = /* glsl */ `
#define PI 3.14159265
const float SHOULDER = 0.85;
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toDisplay(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 expand(vec3 c) { return c / (1.0 - SHOULDER * min(c, 1.0)); }
vec3 compress(vec3 c) { return c / (1.0 + SHOULDER * c); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
uint scramble(uint x) {
  x = x * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return (x >> 22u) ^ x;
}
float hash(uvec3 p) {
  return float(scramble(p.x + scramble(p.y + scramble(p.z)))) / 4294967295.0;
}
float hash(ivec2 p, int seed) { return hash(uvec3(uint(p.x + 40000), uint(p.y + 40000), uint(seed))); }
float noise(vec2 p, int seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  return mix(
    mix(hash(c, seed), hash(c + ivec2(1, 0), seed), f.x),
    mix(hash(c + ivec2(0, 1), seed), hash(c + ivec2(1, 1), seed), f.x), f.y);
}
float clouds(vec2 p, int seed) {
  float sum = 0.0;
  float part = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += part * noise(p, seed + i);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    part *= 0.5;
  }
  return sum / 0.97;
}
const vec3 ICE = vec3(0.80, 0.94, 1.0);
const vec3 CYAN = vec3(0.159, 0.768, 1.0);
const vec3 AMBER = vec3(1.0, 0.479, 0.074);
const vec3 ALIEN = vec3(0.694, 0.258, 1.0);
`;

export const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The footage with the moves of the camera reaction and of whip pans. */
export const FOOTAGE = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uFrame;
uniform float uAspect, uLight, uZoom, uRoll;
uniform vec2 uShift, uWhip;
vec3 look(vec2 uv) { return expand(texture(uFrame, vec2(uv.x, 1.0 - uv.y)).rgb); }
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float c = cos(uRoll), s = sin(uRoll);
  p = mat2(c, s, -s, c) * p / uZoom + uShift;
  vec2 uv = p / vec2(uAspect, 1.0) + 0.5;
  vec3 light = vec3(0.0);
  if (uWhip.y == 0.0) light = look(uv);
  else {
    float start = hash(uvec3(gl_FragCoord.xy, 5u));
    for (int i = 0; i < 40; i++)
      light += look(uv + vec2(uWhip.x + uWhip.y * ((float(i) + start) / 40.0 - 0.5), 0.0));
    light /= 40.0;
  }
  result = vec4(light * uLight, 1.0);
}`;

/** White-out: the picture burns out, then cools down like metal until it is black. */
export const BURN = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene, uWide;
uniform float uAspect, uProgress, uFrames;
uniform vec2 uCentre;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 wide = texture(uWide, vUv).rgb;
  // The white is born where the blast is and has swallowed the whole picture after five frames.
  float away = length(p - uCentre);
  float front = 0.16 + 0.27 * uFrames + 0.035 * uFrames * uFrames;
  float over = exp(-pow(away / front, 1.7)) * smoothstep(-1.5, 1.5, uFrames);
  float all = smoothstep(1.0, 5.0, uFrames);
  over = max(over, all);
  vec3 blown = scene * (1.0 + 5.0 * smoothstep(0.0, 3.0, uFrames) + 26.0 * over) + wide * (2.0 * all + 16.0 * over)
    + 9.0 * over * over + 0.25 * exp(-max(away - front, 0.0) * 4.0);
  // From here on exposure falls: the picture dies from its shadows up, and what was brightest
  // glows on, softer and warmer, until it is gone.
  float haze = clouds(p * vec2(1.6, 2.6) + vec2(0.0, -uProgress * 0.4), 11);
  float fine = clouds(p * 7.0 + haze * 2.0, 23);
  float cooling = smoothstep(0.26, 1.0, uProgress);
  vec3 ember = mix(scene, wide, 0.25 + 0.45 * cooling);
  float hot = luma(ember);
  ember *= pow(hot + 0.015, 0.25 + 0.75 * cooling);
  float exposure = 34.0 * exp(-cooling * mix(8.6, 5.4, clamp(0.55 * haze + 0.45 * fine, 0.0, 1.0)));
  vec3 tint = mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.60, 0.24), smoothstep(0.25, 0.95, uProgress));
  float veil = 7.0 * exp(-max(uFrames - 8.0, 0.0) / mix(1.0, 2.2, clamp(haze * 1.1 + 0.5 * exp(-dot(p, p) * 3.0) - 0.25, 0.0, 1.0)));
  vec3 glow = ember * tint * exposure + veil * mix(vec3(1.0, 0.62, 0.30), vec3(1.0), smoothstep(0.0, 1.6, veil));
  float turn = smoothstep(5.0, 9.0, uFrames);
  result = vec4(mix(blown, glow, turn) * (1.0 - smoothstep(0.82, 1.0, uProgress)), 1.0);
}`;

/** White-out that opens again: exposure comes down slowly, what is brightest stays white longest. */
export const OPEN = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene, uWide;
uniform float uAspect, uFrames, uOpening;
uniform vec2 uCentre;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 wide = texture(uWide, vUv).rgb;
  float away = length(p - uCentre);
  float front = 0.14 + 0.24 * uFrames + 0.045 * uFrames * uFrames;
  float all = smoothstep(1.0, 5.0, uFrames);
  float over = max(exp(-pow(away / front, 1.7)) * smoothstep(-1.5, 1.5, uFrames), all);
  vec3 blown = scene * (1.0 + 5.0 * smoothstep(0.0, 3.0, uFrames) + 26.0 * over) + wide * (2.0 * all + 16.0 * over)
    + 9.0 * over * over + 0.25 * exp(-max(away - front, 0.0) * 4.0);
  float left = 1.0 - uOpening;
  // Quickly at first, so that shapes appear early; the last of the glare takes its time.
  float exposure = exp2(6.6 * pow(left, 4.0));
  float middle = exp(-away * away * 1.4);
  vec3 tint = mix(vec3(1.0), vec3(1.0, 0.93, 0.82), smoothstep(0.0, 0.5, left) * smoothstep(1.0, 0.6, left));
  vec3 veil = vec3(1.0, 0.97, 0.92) * (9.0 * pow(left, 14.0) + 0.42 * pow(left, 4.5) * (0.35 + 0.65 * middle));
  vec3 light = scene * exposure * tint + wide * (exposure - 1.0) * 0.22 + veil;
  result = vec4(mix(blown, light, smoothstep(4.0, 7.0, uFrames)), 1.0);
}`;

/** Darkens the picture softly behind titles. */
export const SHADE = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene, uSoft, uWider;
uniform float uAspect, uDim, uFade, uMist;
uniform vec4 uShade[4];
uniform float uDepth[4], uHold[4];
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 light = texture(uScene, vUv).rgb;
  if (uMist > 0.0) light = mix(light, texture(uSoft, vUv).rgb, uMist);
  float keep = 1.0;
  float hold = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = (p - uShade[i].xy) / uShade[i].zw;
    float on = exp(-pow(dot(d, d), 1.25));
    keep *= 1.0 - uDepth[i] * on;
    hold = max(hold, uHold[i] * on);
  }
  // Where the picture is bright it steps back further, like an iris that closes there: all of it
  // is held below a level against which the letters stand out. Dark places are left alone.
  if (hold > 0.0) {
    float place = luma(mix(texture(uSoft, vUv).rgb, texture(uWider, vUv).rgb, 0.35));
    float level = place * keep;
    keep *= mix(1.0, 0.11 / max(0.11, level), hold);
    float peak = max(light.r, max(light.g, light.b)) * keep;
    keep *= mix(1.0, (0.32 + 0.22 * (1.0 - exp(-max(peak - 0.32, 0.0)))) / max(peak, 0.32), hold);
  }
  light = mix(light, vec3(luma(light)), 0.35 * uDim) * keep * (1.0 - uDim);
  result = vec4(light * uFade, 1.0);
}`;

/** Light that spills down from the sun over the logo; the letters throw their shadows into it. */
export const RAYS = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uLogo;
uniform vec4 uPlace;
uniform vec2 uSun;
uniform vec3 uTint;
uniform float uAspect, uPower, uReach, uTime;
float open(vec2 p) {
  vec2 q = vec2(p.x - uPlace.x, uPlace.y - p.y) / uPlace.zw + 0.5;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0) return 1.0;
  return 1.0 - texture(uLogo, q).g;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 d = p - uSun;
  float far = length(d);
  float angle = atan(d.x, -d.y);
  // Uneven air: shafts of different strength that turn very slowly.
  float shafts = 0.55 + 0.75 * noise(vec2(angle * 7.0 + uTime * 0.10, 2.0), 41)
    + 0.22 * noise(vec2(angle * 23.0 - uTime * 0.16, 7.0), 43);
  float start = hash(uvec3(gl_FragCoord.xy, 9u));
  float free = 0.0;
  float weight = 0.0;
  for (int i = 0; i < 64; i++) {
    float t = (float(i) + start) / 64.0;
    float w = exp(-t * 2.2);
    free += open(mix(p, uSun, t * 0.96)) * w;
    weight += w;
  }
  free = free / weight;
  float fall = exp(-far / (0.25 * uReach)) + 0.10 * exp(-far / (0.9 * uReach));
  float down = 0.35 + 0.65 * smoothstep(0.35, -0.55, d.y / max(far, 1e-3));
  vec3 light = uTint * fall * shafts * down * free * free;
  result = vec4(light * uPower, 0.0);
}`;

/** Anamorphic streak: a thin horizontal line of light with a hot centre. */
export const FLARE = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform float uAspect, uPower, uWidth, uThin;
uniform vec2 uCentre;
uniform vec3 uTint;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) - uCentre;
  float x = abs(p.x) / uWidth;
  float reach = exp(-x * x * 1.6) + 0.35 * exp(-x * 1.4);
  float thread = 0.75 + 0.5 * noise(vec2(p.x * 5.0, 3.0), 3);
  float y = abs(p.y);
  float line = exp(-y / uThin) * 1.0 + exp(-y / (uThin * 5.0)) * 0.20 + exp(-y / (uThin * 24.0)) * 0.035;
  float second = exp(-abs(p.y + uThin * 7.0) / (uThin * 0.7)) * 0.10 * exp(-x * 2.6);
  float core = exp(-length(p * vec2(0.45, 1.0)) / (uThin * 9.0)) * 0.9;
  vec3 light = uTint * (line * reach * thread + second) + mix(uTint, vec3(1.0), 0.75) * core;
  light += vec3(1.0) * exp(-y / (uThin * 0.45)) * exp(-x * 2.2) * 0.8;
  result = vec4(light * uPower, 0.0);
}`;

/** Embers and dust; every particle is a function of its number and the time. */
export const EMBER_VERTEX = /* glsl */ `${COMMON}
uniform float uAspect, uTime, uBurst, uSize;
uniform int uSeed;
out vec2 vCorner;
out vec3 vLight;
out float vSoft;
vec2 place(vec4 r, vec4 s, float near, float t) {
  vec2 p = vec2((r.x - 0.5) * uAspect * 1.5, (r.y - 0.5) * 1.5);
  vec2 out_ = normalize(p * vec2(0.55, 1.0) + vec2(1e-4)) * (0.35 + s.x);
  p = mix(p, p * 0.35, uBurst) + out_ * uBurst * 0.62 * (1.0 - exp(-t * 2.6)) * near;
  vec2 drift = vec2(0.016 + 0.03 * (s.y - 0.5), 0.012 + 0.035 * s.z) * near;
  p += drift * t;
  p += vec2(sin(t * (0.7 + s.w) + r.z * 40.0), cos(t * (0.5 + s.x) + r.w * 40.0)) * 0.012 * near;
  vec2 size = vec2(uAspect * 1.5, 1.5);
  return mod(p + size * 0.5, size) - size * 0.5;
}
void main() {
  int id = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  vec2 corner = vec2(k == 1 || k == 2 || k == 4 ? 1.0 : -1.0, k == 2 || k == 4 || k == 5 ? 1.0 : -1.0);
  vec4 r = vec4(hash(ivec2(id, 0), uSeed), hash(ivec2(id, 1), uSeed), hash(ivec2(id, 2), uSeed), hash(ivec2(id, 3), uSeed));
  vec4 s = vec4(hash(ivec2(id, 4), uSeed), hash(ivec2(id, 5), uSeed), hash(ivec2(id, 6), uSeed), hash(ivec2(id, 7), uSeed));
  float near = mix(0.45, 2.4, r.z * r.z);
  vec2 p = place(r, s, near, uTime);
  vec2 q = place(r, s, near, uTime - 0.012);
  vec2 move = p - q;
  if (length(move) > 0.3) move = vec2(0.0);
  float size = (0.0009 + 0.0017 * pow(r.w, 3.0)) * near * uSize;
  float blur = 0.0035 * max(near - 1.15, 0.0);
  float radius = size + blur;
  float along = length(move);
  vec2 dir = along > 1e-6 ? move / along : vec2(1.0, 0.0);
  vec2 at = p - move * 0.5 + dir * corner.x * (radius + along * 0.5) + vec2(-dir.y, dir.x) * corner.y * radius;
  vCorner = corner;
  vSoft = blur / radius;
  float flicker = 0.62 + 0.38 * sin(uTime * (5.0 + 9.0 * s.y) + s.z * 6.28);
  vec3 tint = s.w < 0.70 ? mix(AMBER, vec3(1.0, 0.72, 0.38), s.x) : ICE * 0.45;
  vLight = tint * flicker * (0.5 + 1.6 * r.w) * size * size / (radius * (radius + along * 0.5));
  gl_Position = vec4(at / vec2(uAspect * 0.5, 0.5), 0.0, 1.0);
}`;

export const EMBER = /* glsl */ `${COMMON}
in vec2 vCorner;
in vec3 vLight;
in float vSoft;
out vec4 result;
uniform float uPower;
void main() {
  float d = length(vCorner);
  float disc = mix(exp(-d * d * 3.5), smoothstep(1.0, 0.8, d) * (0.75 + 0.25 * d), vSoft) * step(d, 1.0);
  result = vec4(vLight * disc * uPower, 0.0);
}`;

/** A quad anywhere in the picture: `uRect` = left, bottom, right, top. */
export const QUAD = /* glsl */ `
uniform vec4 uRect, uCell;
uniform float uAspect;
out vec2 vLocal, vPlace, vUv;
void main() {
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vPlace = mix(uRect.xy, uRect.zw, k);
  vLocal = mix(uCell.xy, uCell.zw, k);
  vec2 clip = vPlace / vec2(uAspect * 0.5, 0.5);
  vUv = clip * 0.5 + 0.5;
  gl_Position = vec4(clip, 0.0, 1.0);
}`;

const LETTER = /* glsl */ `
in vec2 vLocal, vPlace, vUv;
out vec4 result;
uniform sampler2D uCover, uField;
uniform vec2 uWide, uWideField;
uniform vec4 uCell;
uniform float uTexel;
float cover(vec2 p) { return texture(uCover, p / uWide).r; }
float field(vec2 p) { return texture(uField, p / uWideField).r; }
vec2 slope(vec2 p, float e) {
  return vec2(field(p + vec2(e, 0.0)) - field(p - vec2(e, 0.0)),
    field(p + vec2(0.0, e)) - field(p - vec2(0.0, e))) / (2.0 * e);
}
/** 1 inside the cell, falling to 0 at its border, so that glows never show an edge. */
float within() {
  vec2 d = min(vLocal - uCell.xw, uCell.zy - vLocal);
  return smoothstep(0.0, 0.22, min(d.x, d.y));
}
`;

/** Fine lines of text: light gathers into letters, passes through them and scatters again. */
export const LINE = /* glsl */ `${COMMON}${LETTER}
uniform float uReveal, uLeave, uShine, uShineWidth, uGain, uStroke, uGround;
uniform vec3 uTint;
void main() {
  float open = 1.0 - uReveal;
  float blur = 0.20 * open * open + 0.004 * open + 0.17 * uLeave * uLeave;
  float d = field(vLocal);
  float soft = smoothstep(-blur, blur * 0.7, d) * uStroke / (uStroke + blur * 0.62);
  float ink = mix(cover(vLocal), soft, smoothstep(0.002, 0.03, blur));
  float shown = smoothstep(0.0, 0.45, uReveal) * (1.0 - smoothstep(0.35, 1.0, uLeave));
  float band = (vPlace.x - uShine) / uShineWidth;
  float shine = exp(-band * band);
  float glow = (exp(min(d, 0.0) / 0.05) * 0.10 + exp(min(d, 0.0) / 0.17) * 0.055) * within();
  float light = 2.0 + 3.4 * shine + 2.4 * open + 4.5 * smoothstep(0.0, 0.5, uLeave);
  vec3 tint = mix(uTint, vec3(1.0), 0.35 + 0.4 * shine);
  vec3 halo = uTint * glow * (0.5 + 1.5 * shine + 1.4 * open + 1.8 * uLeave);
  // The picture steps back a little around each letter, wider than a shadow would be.
  float ground = exp(min(d, 0.0) / 0.26) * within() * uGround * (1.0 - uLeave);
  result = vec4((tint * light * ink + halo) * uGain, max(ink, ground)) * shown;
}`;

/** The slammed number and word: lit glass with the picture burning through it. */
export const SLAM = /* glsl */ `${COMMON}${LETTER}
uniform sampler2D uScene, uSoft, uWider;
uniform float uTime, uHit, uSpan, uBottom, uTall, uGain, uGlass, uBevel, uShine;
void main() {
  float d = field(vLocal);
  float ink = cover(vLocal);
  vec2 n = slope(vLocal, uTexel * 1.5);
  float edge = 1.0 - smoothstep(0.0, uBevel, d);
  vec3 normal = normalize(vec3(-n.x, n.y, 0.0) * edge * 1.5 + vec3(0.0, 0.0, 1.0));
  vec3 behind = texture(uScene, vUv).rgb;
  vec2 bend = normal.xy * vec2(0.022, 0.035);
  vec3 through = mix(texture(uScene, vUv + bend).rgb, texture(uSoft, vUv + bend).rgb, 0.6);
  vec3 around = texture(uWider, vUv + normal.xy * 0.12).rgb;
  float level = clamp((vPlace.y - uBottom) / uTall, 0.0, 1.0);
  vec3 mood = around / (luma(around) + 0.05);
  mood = mix(vec3(1.0), clamp(mood, 0.0, 2.2), 0.45) * ICE;

  // Body: solid light at the top that takes the colour of the place further down and clears
  // towards the foot, so that the number seems to rise out of the picture.
  float solid = mix(1.0, smoothstep(0.02, 0.92, level), uGlass);
  float detail = clamp(luma(through) / (luma(around) + 0.06), 0.35, 1.9);
  vec3 hue = mix(mood * mood, vec3(0.96, 0.985, 1.0), smoothstep(0.25, 0.95, mix(1.0, level, uGlass)));
  vec3 body = hue * mix(0.10, mix(1.7, 2.35, uGlass), solid * solid) * mix(1.0, detail, 0.35 * uGlass * (1.0 - solid));
  body += through * mix(0.10, 1.7, uGlass * (1.0 - solid));
  // Light falls on it from above the left shoulder and moves on slowly.
  float turn = 2.25 - uTime * 0.42;
  vec3 key = normalize(vec3(cos(turn), sin(turn), 0.40));
  float lit = pow(max(dot(normal, key), 0.0), 4.0) * edge;
  float under = max(dot(normal.xy, -key.xy), 0.0) * edge;
  body *= 1.0 - 0.78 * under;
  body += ICE * lit * 4.6 + around * edge * 0.9;
  body += mix(AMBER, mood, 0.55) * pow(under, 6.0) * 0.5;
  // The foot of the bevel lies in shade, which gives the letters thickness.
  body *= 1.0 - 0.28 * uGlass * smoothstep(uBevel * 2.4, uBevel * 1.0, d) * (1.0 - edge);
  float band = (vPlace.x + (vPlace.y - uBottom) * 0.45 - uShine) / (0.09 * uSpan);
  body += ICE * exp(-band * band) * (0.8 + 1.8 * edge) * mix(1.0, detail, 0.5);
  body *= 1.0 + uHit * 3.2;

  // What burns brighter than the letters stands in front of them.
  float front = smoothstep(1.6, 4.6, max(behind.r, max(behind.g, behind.b))) * uGlass;
  float shut = ink * (1.0 - 0.70 * front);
  float glow = (exp(min(d, 0.0) / 0.022) * 0.05 + exp(min(d, 0.0) / 0.10) * 0.045) * within();
  vec3 halo = mix(ICE, mood, 0.6) * glow * (0.7 + 6.0 * uHit) * (1.0 - ink);
  float ground = exp(min(d, 0.0) / 0.09) * within() * 0.5;
  result = vec4((body * shut + halo) * uGain, max(shut, ground * (1.0 - ink)));
}`;

/** Boss names: written by a scan line, with a short digital tremor. */
export const NAME = /* glsl */ `${COMMON}${LETTER}
uniform float uScan, uTremor, uGain, uShine, uRow, uFlash;
uniform int uFrame;
uniform vec2 uWindow;
uniform vec3 uTint, uSpark;
void main() {
  float slice = floor(vLocal.y * uRow);
  float jolt = hash(ivec2(int(slice), uFrame), 5) - 0.5;
  float keep = step(0.45, hash(ivec2(int(slice) + 90, uFrame), 6));
  vec2 p = vLocal + vec2(jolt * uTremor * 0.75 * keep, 0.0);
  float split = uTremor * 0.10;
  vec3 ink = vec3(cover(p - vec2(split, 0.0)), cover(p), cover(p + vec2(split, 0.0)));
  float ahead = vPlace.x - uScan;
  float written = 1.0 - smoothstep(-0.002, 0.002, ahead);
  float fresh = exp(min(-ahead, 0.0) / 0.001) * exp(-max(-ahead, 0.0) / 0.055);
  float inside = smoothstep(uWindow.x, uWindow.x + 0.006, vPlace.y) * smoothstep(uWindow.y, uWindow.y - 0.006, vPlace.y);
  ink *= written * inside;
  float solid = max(ink.r, max(ink.g, ink.b));
  float d = field(p);
  float top = smoothstep(1.45, 0.45, vLocal.y);
  float band = (vPlace.x - uShine) / 0.07;
  float light = 1.45 + 0.45 * top + 2.0 * exp(-band * band) + 2.4 * uFlash;
  vec3 color = mix(uTint, uSpark * 3.4, clamp(fresh * 0.85, 0.0, 1.0)) * light;
  color *= 1.0 - uTremor * 0.35 * step(0.5, fract(gl_FragCoord.y / 6.0));
  float glow = (exp(min(d, 0.0) / 0.10) * 0.05 + exp(min(d, 0.0) / 0.3) * 0.02) * within() * written * inside;
  float ground = exp(min(d, 0.0) / 0.22) * within() * written * inside * 0.42;
  result = vec4((color * ink + mix(uTint, uSpark, 0.6) * glow * (1.0 + 5.0 * fresh + 3.0 * uFlash)) * uGain, max(solid, ground));
}`;

/** Thin lines and bars of light. `uFadeX` softens the ends (parts of the length). */
export const RULE = /* glsl */ `${COMMON}
in vec2 vLocal, vPlace;
out vec4 result;
uniform vec3 uTint;
uniform vec2 uFadeX;
uniform float uPower, uAlpha, uHot;
void main() {
  float ends = smoothstep(0.0, max(uFadeX.x, 1e-4), vLocal.x) * smoothstep(0.0, max(uFadeX.y, 1e-4), 1.0 - vLocal.x);
  float y = abs(vLocal.y);
  float w = fwidth(vLocal.y);
  float line = clamp((0.34 - y) / w + 0.5, 0.0, 1.0);
  float hot = exp(-pow((vLocal.x - uHot) / 0.05, 2.0));
  result = vec4(uTint * line * ends * (uPower + hot * 4.0), line * ends * uAlpha);
}`;

/** The logo: brushed metal letters in the light that passes over them. */
export const LOGO = /* glsl */ `${COMMON}
in vec2 vLocal, vPlace, vUv;
out vec4 result;
uniform sampler2D uLogo, uWider;
uniform vec2 uLogoSize;
uniform vec4 uBlade;
uniform vec2 uSun;
uniform vec3 uWarm;
uniform float uTexel, uTime, uFront, uBack, uIgnite, uGain, uPad, uEdge;
float dist(vec2 p) { return texture(uLogo, p / uLogoSize).r; }
void main() {
  vec4 map = texture(uLogo, vLocal / uLogoSize);
  float e = max(uTexel, 0.6);
  vec2 n = vec2(dist(vLocal + vec2(e, 0.0)) - dist(vLocal - vec2(e, 0.0)),
    dist(vLocal + vec2(0.0, e)) - dist(vLocal - vec2(0.0, e))) / (2.0 * e);
  float d = map.r;
  vec2 at = vLocal - uPad;
  float wide = 4.6;
  float bevel = 1.0 - smoothstep(wide * 0.55, wide, d);
  // The face is very slightly domed, so that light runs over it instead of switching it on.
  float dome = 1.0 - smoothstep(0.0, 17.0, d);
  vec3 normal = normalize(vec3(-n.x, n.y, 0.0) * (bevel * 1.25 + dome * 0.10) + vec3(0.0, 0.0, 1.0));
  float brushed = noise(at * vec2(0.055, 1.9), 71) * 0.6 + noise(at * vec2(0.16, 4.3), 72) * 0.4 - 0.5;
  normal.y += brushed * 0.020 * (1.0 - bevel);

  // The first light of the sun runs over the letters as a front, from the middle outwards.
  vec2 way = vPlace - uSun;
  float reach = length(way * vec2(1.0, 0.8));
  float lit = smoothstep(-0.10, 0.10, uFront - reach);
  float near = (uFront - 0.03 - reach) / 0.055;
  float beam = exp(-near * near);
  vec3 lamp = normalize(vec3(-way, 0.36));
  vec3 key = normalize(vec3(-0.10, 0.80, 0.62));
  float diffuse = max(dot(normal, key), 0.0);
  float gradient = mix(0.66, 1.12, smoothstep(160.0, 12.0, at.y));
  float close = 1.0 / (1.0 + dot(way, way) * 3.2);
  vec3 metal = vec3(0.92, 0.96, 1.0);
  vec3 light = metal * (0.10 + 2.55 * diffuse * diffuse) * gradient * mix(0.012, 0.72 + 0.42 * close, lit);
  float glint = pow(max(dot(normal, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 30.0);
  light += uWarm * beam * (glint * 5.0 + 0.40 + bevel * 1.0);
  float top = pow(max(dot(normal, normalize(vec3(-way.x * 0.8, max(-way.y, 0.25), 0.16))), 0.0), 3.0) * bevel;
  light += uWarm * top * (0.10 + 3.6 * lit * close + 3.0 * uBack * close);
  vec3 around = texture(uWider, vUv + normal.xy * vec2(0.10, 0.22)).rgb;
  light += around * (0.10 + 0.45 * bevel);
  // On the beat the sun stands behind the upper edges alone.
  float rim = exp(-max(d, 0.0) / 1.3) * smoothstep(0.1, 0.9, n.y);
  light += uWarm * rim * uBack * 3.0 * close;
  // Cuts and the gap at the wing are deep and dark.
  float solid = clamp(map.b, 0.0, 1.0);
  vec3 deep = metal * 0.022;
  light = mix(deep, light, solid);

  // The light in the A.
  vec2 b = vec2(abs(at.x - uBlade.x), abs(at.y - mix(uBlade.y, uBlade.z, 0.5)));
  float half_ = (uBlade.z - uBlade.y) * 0.5 * smoothstep(0.0, 0.6, uIgnite);
  float away = length(max(b - vec2(uBlade.w * 0.4, half_), 0.0));
  float blade = 1.0 - smoothstep(uBlade.w * 0.6 - uEdge, uBlade.w * 0.6 + uEdge, away);
  float flash = exp(-uIgnite * 2.2) * step(1e-4, uIgnite);
  float glow = exp(-away / 4.5) * 0.50 + exp(-away / 17.0) * (0.10 + 0.5 * flash);
  float on = step(1e-4, uIgnite);
  vec3 lamps = (CYAN * glow * (1.0 + 5.0 * flash) + vec3(0.80, 0.97, 1.0) * blade * (4.0 + 12.0 * flash)) * on;
  float fade = smoothstep(0.0, 24.0, min(min(vLocal.x, uLogoSize.x - vLocal.x), min(vLocal.y, uLogoSize.y - vLocal.y)));
  result = vec4((light * map.g + lamps * fade) * uGain, map.g);
}`;

/** Radial smear and colour split of the lens when something hits. */
export const LENS = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene;
uniform float uAspect, uSmear, uSplit;
uniform vec2 uKick;
void main() {
  vec2 p = vUv - 0.5;
  float edge = dot(p * vec2(uAspect, 1.0), p * vec2(uAspect, 1.0));
  float split = uSplit * (0.35 + 1.9 * edge);
  int count = uSmear + length(uKick) > 0.0008 ? 24 : 1;
  float start = count > 1 ? hash(uvec3(gl_FragCoord.xy, 3u)) : 0.5;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < count; i++) {
    float t = (float(i) + start) / float(count);
    float zoom = 1.0 - uSmear * t;
    vec2 centre = 0.5 + uKick * (t - 0.5);
    sum += vec3(
      texture(uScene, p * zoom * (1.0 - split) + centre).r,
      texture(uScene, p * zoom + centre).g,
      texture(uScene, p * zoom * (1.0 + split) + centre).b);
  }
  result = vec4(sum / float(count), 1.0);
}`;

/** First step of the glow: only light above the level of ordinary footage. */
export const BRIGHT = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uSource;
uniform vec2 uPixel;
uniform float uKnee;
vec3 bright(vec2 uv) {
  vec3 c = min(texture(uSource, uv).rgb, 24.0);
  float top = max(c.r, max(c.g, c.b));
  float over = clamp(top - uKnee * 0.5, 0.0, uKnee);
  over = max(over * over / (2.0 * uKnee), top - uKnee);
  return c * over / max(top, 1e-4) / (1.0 + top * 0.06);
}
void main() {
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 2; y++)
    for (int x = 0; x < 2; x++)
      sum += bright(vUv + (vec2(x, y) - 0.5) * uPixel * 2.0);
  result = vec4(sum * 0.25, 1.0);
}`;

export const DOWN = /* glsl */ `
in vec2 vUv;
out vec4 result;
uniform sampler2D uSource;
uniform vec2 uPixel;
vec3 at(float x, float y) { return texture(uSource, vUv + vec2(x, y) * uPixel).rgb; }
void main() {
  vec3 near = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  vec3 cross_ = at(0.0, -2.0) + at(0.0, 2.0) + at(-2.0, 0.0) + at(2.0, 0.0);
  vec3 far = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
  result = vec4(near * 0.125 + at(0.0, 0.0) * 0.125 + cross_ * 0.0625 + far * 0.03125, 1.0);
}`;

export const UP = /* glsl */ `
in vec2 vUv;
out vec4 result;
uniform sampler2D uSource;
uniform vec2 uPixel;
uniform float uWeight;
vec3 at(float x, float y) { return texture(uSource, vUv + vec2(x, y) * uPixel).rgb; }
void main() {
  vec3 sum = at(0.0, 0.0) * 4.0;
  sum += (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0;
  sum += at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  result = vec4(sum / 16.0 * uWeight, 1.0);
}`;

/** One step of the horizontal streak of bright lights. */
export const STREAK = /* glsl */ `
in vec2 vUv;
out vec4 result;
uniform sampler2D uSource;
uniform vec2 uPixel;
uniform float uStep;
void main() {
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int i = -4; i <= 4; i++) {
    float w = exp(-float(i * i) / 7.0);
    sum += texture(uSource, vUv + vec2(float(i) * uStep, 0.0) * uPixel).rgb * w;
    weight += w;
  }
  result = vec4(sum / weight, 1.0);
}`;

/** Glow, exposure, grade, grain and letterbox; writes the finished picture. */
export const FINAL = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene, uGlow, uTight, uWide, uStreak, uLevel;
uniform float uAspect, uFlash, uFade, uBar, uLook, uGrain, uGrainSize, uStreakPower;
uniform vec2 uSize;
uniform vec3 uVeil;
uniform float uSpill;
uniform int uFrame;
float grain(vec2 pixel, int seed) {
  float fine = hash(ivec2(pixel), seed) + hash(ivec2(pixel), seed + 1) - 1.0;
  if (uGrainSize <= 1.05) return fine;
  float coarse = noise(pixel / uGrainSize, seed + 2) + noise(pixel / uGrainSize + 31.5, seed + 3) - 1.0;
  return fine * 0.35 + coarse * 1.05;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 light = texture(uScene, vUv).rgb;
  vec3 wide = texture(uWide, vUv).rgb;
  // Halation: bright light scatters in the film base and comes back warm.
  light += texture(uGlow, vUv).rgb * 0.036 * uLook;
  light += texture(uTight, vUv).rgb * vec3(0.055, 0.018, 0.006) * uLook;
  light += texture(uStreak, vUv).rgb * vec3(0.35, 0.72, 1.0) * uStreakPower;
  // A flash is exposure first; the veil that lifts the blacks is gone after a few frames.
  // A picture that is bright by itself, such as an explosion, needs far less of both.
  float bright = 0.0;
  if (uFlash > 0.002)
    for (int i = 0; i < 24; i++)
      bright += compress(texture(uLevel, (vec2(i % 6, i / 6) + 0.5) / vec2(6.0, 4.0)).rgb).g / 24.0;
  float room = 1.0 / (1.0 + pow(bright / 0.075, 2.0));
  light *= 1.0 + mix(0.7, 13.0, room) * uFlash;
  light += wide * mix(0.6, uSpill, room) * uFlash;
  light += uVeil * mix(0.1, 1.0, room) * pow(uFlash, 2.4) * (1.0 - 0.75 * smoothstep(0.0, 1.0, length(p)));
  light *= uFade;
  light *= 1.0 - uLook * 0.16 * smoothstep(0.35, 1.05, length(p * vec2(0.92, 1.1)));

  vec3 color = toDisplay(clamp(compress(light), 0.0, 1.0));
  float l = dot(color, vec3(0.299, 0.587, 0.114));
  // Gentle film curve and a trace of cool shadows against warm highlights.
  vec3 curve = color * color * (3.0 - 2.0 * color);
  color = mix(color, curve, 0.15 * uLook);
  color += uLook * vec3(-0.005, 0.0, 0.006) * (1.0 - l) * smoothstep(0.04, 0.25, l);
  color += uLook * vec3(0.008, 0.003, -0.008) * smoothstep(0.5, 1.0, l);

  int seed = uFrame * 8;
  vec2 pixel = gl_FragCoord.xy;
  vec3 speck = vec3(grain(pixel, seed)) * 0.75 + 0.25 * vec3(
    grain(pixel + 11.0, seed + 4), grain(pixel + 23.0, seed + 4), grain(pixel + 37.0, seed + 4));
  float amount = uGrain * (0.16 + 1.14 * smoothstep(0.0, 0.2, l)) * (1.0 - 0.72 * smoothstep(0.45, 1.0, l));
  // Black film has no grain: silence has to be still.
  float lit = smoothstep(0.0, 0.012, l);
  color += speck * amount * lit;
  color += (hash(ivec2(pixel), seed + 6) + hash(ivec2(pixel), seed + 7) - 1.0) / 255.0 * step(0.0001, uGrain) * lit;

  float edge = min(vUv.y, 1.0 - vUv.y) * uSize.y - uBar * uSize.y;
  color *= clamp(edge + 0.5, 0.0, 1.0);
  result = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

/** A layer drawn with canvas 2D: flat signs that shine a little. */
export const OVERLAY = /* glsl */ `${COMMON}
in vec2 vUv;
out vec4 result;
uniform sampler2D uLayer;
uniform float uGain, uLight;
void main() {
  vec4 ink = texture(uLayer, vec2(vUv.x, 1.0 - vUv.y));
  vec3 color = toLinear(ink.rgb / max(ink.a, 1e-4));
  result = vec4(color * ink.a * uGain, ink.a) * uLight;
}`;
