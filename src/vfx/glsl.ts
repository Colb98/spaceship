/** Shader code shared by the effects. */

/** Uniforms that `VfxFrame` sets on every effect material. */
export const FRAME_GLSL = `
precision highp float;
uniform mat4 viewProjection;
uniform float now;
uniform vec3 eye;
uniform vec3 eyeVelocity;
uniform vec3 eyeForward;
uniform vec3 eyeUp;
/** Width of one pixel at a distance of one metre. */
uniform float pixel;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;
`;

/** Balls of dense gas that hide what lies in or behind them. */
export const VEIL_COUNT = 8;

/**
 * Share of the light from a place that gets through the clouds in between. Sparks and flames are
 * drawn over the finished picture, so they have to dim themselves, or fog would hide nothing.
 */
export const VEIL_GLSL = `
/** centre and radius */
uniform vec4 veils[${String(VEIL_COUNT)}];
uniform float veilDensity;
float clearTo(vec3 p) {
  if (veilDensity <= 0.0) return 1.0;
  vec3 d = p - eye;
  float len = max(length(d), 1e-3);
  vec3 w = d / len;
  float thick = 0.0;
  for (int i = 0; i < ${String(VEIL_COUNT)}; i++) {
    if (veils[i].w <= 0.0) break;
    vec3 q = eye - veils[i].xyz;
    float b = dot(q, w);
    float h = b * b - dot(q, q) + veils[i].w * veils[i].w;
    if (h <= 0.0) continue;
    h = sqrt(h);
    // The first metres stay clear, as in the clouds themselves.
    float from = max(-b - h, 30.0);
    float to = min(-b + h, len);
    // Thin at the rim: a grazing line meets little gas.
    thick += max(to - from, 0.0) * min(h / veils[i].w, 1.0);
  }
  return exp(-thick * veilDensity);
}
`;

export const VEIL_UNIFORMS = ['veils', 'veilDensity'] as const;

export const FRAME_UNIFORMS = [
  'viewProjection',
  'now',
  'eye',
  'eyeVelocity',
  'eyeForward',
  'eyeUp',
  'pixel',
  'sunDirection',
  'sunColor',
  'ambientColor',
] as const;

/** Number of moving lights, in the scene and in the effect shaders. */
export const LIGHT_COUNT = 6;

/** Light of explosions on smoke and debris. xyz position, w unused; rgb is intensity in m². */
export const LIGHTS_GLSL = `
uniform vec4 lightPlaces[${String(LIGHT_COUNT)}];
uniform vec4 lightColors[${String(LIGHT_COUNT)}];
`;

export const LIGHT_UNIFORMS = ['lightPlaces', 'lightColors'] as const;

/** Distance to the scene behind a pixel, along the view axis. */
export const DEPTH_GLSL = `
uniform vec2 screenSize;
#ifdef SCENE_DEPTH
uniform highp sampler2D sceneDepth;
float sceneDistance() {
  float z = texture2D(sceneDepth, gl_FragCoord.xy / screenSize).r;
  return z <= 0.0 ? 1e9 : z;
}
#else
float sceneDistance() { return 1e9; }
#endif
`;

export const MATH_GLSL = `
const float TAU = 6.2831853;
float hash1(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  return fract(p * (p + p));
}
vec3 hash3(float p) {
  vec3 q = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
float hash2d(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2d(i), hash2d(i + vec2(1.0, 0.0)), f.x),
    mix(hash2d(i + vec2(0.0, 1.0)), hash2d(i + vec2(1.0, 1.0)), f.x),
    f.y);
}
float hash3d(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3d(i), hash3d(i + vec3(1, 0, 0)), f.x),
        mix(hash3d(i + vec3(0, 1, 0)), hash3d(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3d(i + vec3(0, 0, 1)), hash3d(i + vec3(1, 0, 1)), f.x),
        mix(hash3d(i + vec3(0, 1, 1)), hash3d(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;

/**
 * Colour and brightness of hot matter. 1 is white-hot; cooling goes through yellow and orange
 * to a dark orange. It stops there on purpose, because red is reserved for warnings.
 */
export const FIRE_GLSL = `
vec3 heatHue(float t) {
  t = clamp(t, 0.0, 1.0);
  return vec3(1.0, 0.29 + 0.63 * pow(t, 1.9), 0.014 + 0.8 * pow(t, 3.6));
}
vec3 heatLight(float t) {
  return heatHue(t) * pow(max(t, 0.0), 2.3);
}
`;
