import { MATH_GLSL } from '@/vfx/glsl';
import { VOLUME_NOISE_GLSL } from '@/vfx/VolumeNoise';
import { SKY_WINDOW_GLSL } from '@/world/render/SkyWindow';

/** Numbers of the kinds of portals in the shaders. */
export const KIND_CODE = { gate: 0, rift: 1, thread: 2 } as const;

/** Share of the radius that the quad of a surface reaches beyond the opening. */
const SURFACE_MARGIN = 1.12;
/** The same for the quad with everything around the opening: cracks, strands, glow. */
const RIM_MARGIN = 2.1;

const VERTEX_INPUTS = `
precision highp float;
attribute vec3 position;
/** centre, radius */
attribute vec4 place;
/** rotation of the mouth */
attribute vec4 attitude;
/** rotation from this mouth to the other one */
attribute vec4 passage;
/** centre of the other mouth, kind */
attribute vec4 exit;
/** open, shut, surge of a passage, seed */
attribute vec4 state;
/** colour, strength of the glow */
attribute vec4 tint;
/** place on the disc, age, strength */
attribute vec4 rippleA;
attribute vec4 rippleB;
uniform mat4 viewProjection;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vPassage;
varying vec4 vExit;
varying vec4 vState;
varying vec4 vTint;
varying vec4 vRippleA;
varying vec4 vRippleB;
varying vec3 vSide;
varying vec3 vUp;
varying vec3 vPlace;
vec3 rotate(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

const placeQuad = (margin: number): string => `
${VERTEX_INPUTS}
void main() {
  vUv = position.xy * ${margin.toFixed(2)};
  vSide = rotate(vec3(1.0, 0.0, 0.0), attitude);
  vUp = rotate(vec3(0.0, 1.0, 0.0), attitude);
  vPlace = place.xyz;
  vWorld = place.xyz + (vSide * vUv.x + vUp * vUv.y) * place.w;
  vPassage = passage;
  vExit = exit;
  vState = state;
  vTint = tint;
  vRippleA = rippleA;
  vRippleB = rippleB;
  gl_Position = place.w > 0.0 ? viewProjection * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const FRAGMENT_INPUTS = `
precision highp float;
precision highp int;
uniform vec3 eye;
uniform float now;
#define time now
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vPassage;
varying vec4 vExit;
varying vec4 vState;
varying vec4 vTint;
varying vec4 vRippleA;
varying vec4 vRippleB;
varying vec3 vSide;
varying vec3 vUp;
varying vec3 vPlace;
`;

/**
 * How far a point of the disc lies from the middle of the opening, 1 at its border. The border
 * of a built ring is round, a crack is ragged, and the web of the Riftweaver sags between the
 * strands that hold it. Needs MATH_GLSL and the volume noise.
 */
const SHAPE_GLSL = `
const float STRANDS = 9.0;
float openingAt(vec2 uv, float kind, float open, float seed) {
  float r = length(uv);
  if (kind < 0.5) return r;
  vec2 way = uv / max(r, 1e-3);
  if (kind < 1.5) {
    // Space tears along a line first, then the gap is pulled wide.
    vec2 q = vec2(uv.x / max(open * open * (3.0 - 2.0 * open), 0.015), uv.y);
    float coarse = textureLod(volumeNoise, vec3(way * 0.42 + seed, time * 0.018 + seed), 0.0).a;
    float fine = textureLod(volumeNoise, vec3(way * 1.3 - seed, time * 0.05), 0.0).g;
    return length(q) / (0.86 + 0.2 * coarse * coarse + 0.07 * fine);
  }
  float a = atan(uv.y, uv.x) / TAU * STRANDS + seed;
  float sag = abs(fract(a) - 0.5) * 2.0;
  return r / max(open * (0.89 + 0.12 * sag * sag), 0.02);
}
`;

/** Shared by both ways to draw a surface: `behind(ray)` gives the light from the other side. */
const SURFACE_MAIN = `
vec3 turned(vec3 v) { return v + 2.0 * cross(vPassage.xyz, cross(vPassage.xyz, v) + vPassage.w * v); }

/** A shot or a ship went through here: rings run outwards and drag the picture along. */
vec3 rippleOf(vec4 ripple) {
  if (ripple.w <= 0.0) return vec3(0.0);
  vec2 off = vUv - ripple.xy;
  float d = length(off);
  float fade = exp(-ripple.z * 4.5) * ripple.w;
  float wave = sin(d * 46.0 - ripple.z * 34.0) * exp(-d * 5.0) * fade;
  float spot = exp(-d * d * 150.0) * exp(-ripple.z * 11.0) * ripple.w;
  return vec3(off / max(d, 1e-3) * wave, spot * 2.2 + max(wave, 0.0) * 0.45);
}

void main() {
  float kind = vExit.w;
  float open = vState.x;
  float shut = vState.y;
  float surge = vState.z;
  float r = length(vUv);
  float at = openingAt(vUv, kind, open, vState.w);
  if (at > 1.0) discard;
  vec2 way = vUv / max(r, 1e-3);
  vec4 slow = textureLod(volumeNoise, vec3(vUv * 0.45, time * 0.035 + vState.w), 0.0);
  vec4 quick = textureLod(volumeNoise, vec3(vUv * 1.15 + slow.rb * 0.25, time * 0.09 + 0.4), 0.0);

  // In a built ring the surface grows from the emitters to the middle; its edge is torn.
  float tear = 0.0;
  if (kind < 0.5) {
    float front = 1.0 - open * 1.25 + (quick.r - 0.5) * 0.35 * step(open, 0.999);
    if (r < front) discard;
    tear = exp(-(r - front) * 16.0) * (1.0 - smoothstep(0.92, 1.0, open));
  } else {
    tear = (1.0 - smoothstep(0.85, 1.0, open)) * exp((at - 1.0) * 7.0);
  }

  // Space bends towards the rim like the edge of a lens, and ripples a little everywhere.
  float bend = smoothstep(kind < 0.5 ? 0.62 : 0.45, 1.0, at);
  float crest = 1.35 * (1.0 - surge);
  float wave = sin((r - crest) * 22.0) * exp(-abs(r - crest) * 6.0) * surge;
  vec3 hits = rippleOf(vRippleA) + rippleOf(vRippleB);
  vec2 push = way * (bend * bend * 0.5 + wave * 0.16)
    + (quick.rb - 0.5) * (0.004 + 0.16 * bend * bend + 0.1 * surge) + hits.xy * 0.14;
  vec3 ray = normalize(vWorld - eye);
  vec3 bent = normalize(ray + vSide * push.x + vUp * push.y);
  vec3 color = behind(bent);
  // Colours part where the light bends most.
  vec2 part = way * bend * 0.05;
  vec3 out_ = turned(normalize(bent + vSide * part.x + vUp * part.y));
  vec3 in_ = turned(normalize(bent - vSide * part.x - vUp * part.y));
  color.r += (textureLod(windowSky, out_, 1.0).r - textureLod(windowSky, in_, 1.0).r) * 0.6;
  color.b += (textureLod(windowSky, in_, 1.0).b - textureLod(windowSky, out_, 1.0).b) * 0.6;

  vec3 glow = vTint.rgb;
  vec3 white = mix(glow, vec3(1.0), 0.5);
  float power = vTint.a;
  float angle = atan(vUv.y, vUv.x);
  if (kind < 0.5) {
    // Threads of plasma that lick from the emitters inwards.
    vec3 p = vec3(way * 0.62, r * 0.55 + time * 0.12);
    float lick = textureLod(volumeNoise, p + slow.rgb * 0.08, 0.0).a;
    float fine = textureLod(volumeNoise, p * 2.7 + quick.rgb * 0.1, 0.0).g;
    float plasma = smoothstep(0.45, 1.05, lick + fine * 0.35) * smoothstep(0.8, 1.0, r);
    float halo = pow(r, 22.0);
    color *= 1.0 - 0.6 * halo;
    color += (glow * (plasma * 0.55 + halo * 0.4) + white * (pow(r, 60.0) * 1.3 + plasma * plasma * halo * 0.9)) * power;
  } else if (kind < 1.5) {
    // The lips of the crack: black where nothing is left, then a hair of hard light.
    float vein = textureLod(volumeNoise, vec3(way * 0.9, at * 0.8 - time * 0.08), 0.0).a;
    float edge = smoothstep(0.80, 0.97, at + (vein - 0.6) * 0.1);
    color *= 1.0 - 0.93 * edge;
    float hair = exp(-abs(at - 0.965) * 90.0) * (0.35 + 1.3 * vein * vein);
    float inner = exp(-abs(at - 0.84 - 0.05 * vein) * 60.0) * vein * vein * vein;
    float flicker = 0.75 + 0.35 * sin(time * 23.0 + angle * 5.0) * sin(time * 9.0 - angle * 3.0);
    color += (white * hair * 3.4 + glow * (inner * 1.7 + edge * vein * 0.12)) * flicker * power;
  } else {
    // Silk: rings of thread that sag between the strands, and the strands themselves.
    float a = angle / TAU * STRANDS + vState.w;
    float strand = abs(fract(a + 0.5) - 0.5) / STRANDS * TAU * r;
    float px = fwidth(at) + 1e-4;
    float rings = smoothstep(px * 1.8, 0.0, abs(fract(at * 13.0 + 0.5) - 0.5) / 13.0) * smoothstep(0.72, 0.98, at);
    float lines = smoothstep(0.012 + px, 0.0, strand) * smoothstep(0.7, 1.0, at);
    float run = 0.4 + 0.9 * pow(0.5 + 0.5 * sin(at * 40.0 + time * 9.0 + floor(a) * 2.1), 3.0);
    float lip = exp(-(1.0 - at) * 34.0);
    color *= 1.0 - 0.5 * lip;
    color += (white * (lip * 1.7 + lines * run * 1.6) + glow * (rings * (0.5 + run) * 0.8 + bend * 0.12)) * power;
  }

  if (shut > 0.0) {
    // Asleep: black glass that mirrors a little of this side, with the pattern of its emitters.
    vec3 n = normalize(cross(vSide, vUp));
    if (dot(n, ray) > 0.0) n = -n;
    float graze = pow(1.0 - abs(dot(n, ray)), 3.0);
    vec3 mirror = textureLod(windowSky, reflect(ray, n), 3.0).rgb;
    float spokes = smoothstep(0.9, 1.0, abs(cos(angle * 6.0))) * smoothstep(0.35, 0.95, r) * smoothstep(1.0, 0.9, r);
    float circles = smoothstep(0.012, 0.0, abs(r - 0.62)) + smoothstep(0.012, 0.0, abs(r - 0.86));
    vec3 dark = mirror * (0.12 + 0.7 * graze) + glow * (0.02 + (spokes * 0.05 + circles * 0.1) * (0.8 + 0.2 * sin(time * 0.9)))
      + glow * smoothstep(0.93, 1.0, r) * 0.25;
    // It seals from the rim to the middle.
    float seal = smoothstep(0.0, 0.12, r - 1.12 + shut * 1.3);
    float line = exp(-abs(r - 1.12 + shut * 1.3) * 26.0) * step(shut, 0.999);
    color = mix(color, dark, seal) + white * line * 1.4;
  }

  color += white * (tear * 3.0 + hits.z * power) + glow * surge * (0.18 + 1.6 * max(wave, 0.0));
  // A film on the surface, seen at a flat angle.
  float film = pow(1.0 - abs(dot(ray, normalize(cross(vSide, vUp)))), 4.0);
  color += glow * film * 0.3 * power * (1.0 - 0.8 * shut);
  gl_FragColor = vec4(color, 1.0);
}`;

/** Every surface: the gas of the sky on the other side, in the right direction. */
const PLAIN_VIEW = `
uniform samplerCube windowSky;
vec3 turned(vec3 v);
vec3 behind(vec3 ray) { return textureLod(windowSky, turned(ray), 0.0).rgb; }
`;

/**
 * The nearest mouths: stars, suns and planets as they stand over there, the picture of ships
 * and rocks near the exit, and a mark for a weak spot that can be hit through the portal.
 */
const TRUE_VIEW = `
${SKY_WINDOW_GLSL}
uniform sampler2D glimpse;
uniform mat4 glimpseMatrix;
/** 1 while there is a picture; how far the full view has been blended in */
uniform vec2 share;
/** place and size, then colour and strength */
uniform vec4 lamp;
uniform vec4 lampColor;
vec3 turned(vec3 v);
vec3 behind(vec3 ray) {
  vec3 d = turned(ray);
  vec3 plain = textureLod(windowSky, d, 0.0).rgb;
  vec3 from = vExit.xyz + turned(vWorld - vPlace);
  vec3 color = mix(plain, lookInto(from, d), share.y);
  if (share.x > 0.0) {
    vec4 clip = glimpseMatrix * vec4(eye + ray * 100.0, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    if (clip.w > 0.0 && uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
      vec4 near = textureLod(glimpse, uv, 0.0);
      color = mix(color, color * (1.0 - near.a) + near.rgb, share.y);
    }
  }
  if (lampColor.w > 0.0) {
    vec3 off = lamp.xyz - from;
    float far = length(off);
    float angle = acos(clamp(dot(off / far, d), -1.0, 1.0)) * far / lamp.w;
    color += lampColor.rgb * lampColor.w * (1.7 * exp(-angle * angle * 1.6) + 0.16 / (1.0 + angle * angle * 0.5));
  }
  return color;
}
`;

export const SURFACE_VERTEX = placeQuad(SURFACE_MARGIN);
export const PLAIN_SURFACE = `
${FRAGMENT_INPUTS}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${SHAPE_GLSL}
${PLAIN_VIEW}
${SURFACE_MAIN}`;
/** The sky window brings a hash of its own, so the helpers here must not clash with it. */
export const TRUE_SURFACE = `
${FRAGMENT_INPUTS}
${VOLUME_NOISE_GLSL}
const float TAU = 6.2831853;
${SHAPE_GLSL}
${TRUE_VIEW}
${SURFACE_MAIN}`;

/** Puts the surfaces into the depth map: what lies behind them must not shine through. */
export const SURFACE_DEPTH = `
${FRAGMENT_INPUTS}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${SHAPE_GLSL}
uniform vec3 eyeForward;
void main() {
  if (openingAt(vUv, vExit.w, vState.x, vState.w) > 1.0) discard;
  if (vExit.w < 0.5 && length(vUv) < 1.0 - vState.x * 1.25) discard;
  gl_FragColor = vec4(dot(vWorld - eye, eyeForward), 0.0, 0.0, 1.0);
}`;

export const RIM_VERTEX = placeQuad(RIM_MARGIN);

/** What surrounds an opening: glow of a ring, cracks in space, or a web that holds the hole. */
export const RIM_FRAGMENT = `
${FRAGMENT_INPUTS}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${SHAPE_GLSL}
void main() {
  float kind = vExit.w;
  float open = vState.x;
  float r = length(vUv);
  if (r > ${RIM_MARGIN.toFixed(2)}) discard;
  float at = openingAt(vUv, kind, open, vState.w);
  vec2 way = vUv / max(r, 1e-3);
  float a = atan(vUv.y, vUv.x);
  float power = vTint.a * (1.0 - 0.9 * vState.y);
  float surge = vState.z;
  vec3 glow = vTint.rgb;
  vec3 white = mix(glow, vec3(1.0), 0.5);
  float outside = smoothstep(0.99, 1.0, at);
  float cover = 0.0;
  float light = 0.0;
  float hot = 0.0;
  if (kind < 0.5) {
    // Light that spills over the solid ring, and a shock that leaves it when something passes.
    light = exp(-abs(r - 1.0) * 26.0) * 0.32 * open + exp(-max(r - 1.0, 0.0) * 5.5) * 0.045 * open;
    light *= outside;
  } else if (kind < 1.5) {
    // Cracks run out of the gap, black inside, each with a bright edge, and fork on the way.
    float far = max(at - 1.0, 0.0);
    vec3 q = vec3(way * 0.75, far * 0.16 + vState.w);
    vec4 wide = textureLod(volumeNoise, q, 0.0);
    vec4 fine = textureLod(volumeNoise, vec3(way * 2.1 + wide.rb * 0.12, far * 0.35 - vState.w), 0.0);
    float ridge = wide.a * 0.72 + fine.a * 0.34;
    float reach = exp(-far * 3.4) * open;
    float limit = 0.96 - 0.5 * reach;
    float crack = smoothstep(limit, limit + 0.05, ridge) * smoothstep(0.02, 0.2, reach);
    float edge = smoothstep(0.1, 0.0, abs(ridge - limit)) * smoothstep(0.02, 0.2, reach);
    float pulse = 0.55 + 0.6 * pow(0.5 + 0.5 * sin(far * 26.0 - time * 7.0 + wide.b * 20.0), 2.0);
    cover = max(crack * 0.92, exp(-far * 30.0) * 0.85) * outside;
    hot = edge * pulse * outside * reach * 1.9 + exp(-abs(at - 1.0) * 60.0) * 1.7;
    light = exp(-far * 5.0) * 0.11 * (0.6 + wide.r) * open;
  } else {
    // A web spun around the hole: long strands with threads across, more and more loose outwards.
    float turn = a / TAU * STRANDS + vState.w;
    float cell = floor(turn);
    float sway = 0.05 * sin(time * 1.3 + floor(turn + 0.5) * 2.7) * (r - 1.0);
    float strand = abs(fract(turn + 0.5 + sway) - 0.5) / STRANDS * TAU * r;
    float px = fwidth(r) + 1e-4;
    float reach = 0.55 + 0.5 * hash1(floor(turn + 0.5) + 3.0);
    float left = smoothstep(reach, 0.0, r - 1.0) * outside * open;
    float width = max(0.006, px * 0.8);
    float line = exp(-strand * strand / (width * width)) * min(0.006 / width + 0.2, 1.0);
    float sag = abs(fract(turn) - 0.5) * 2.0;
    float y = (r - 0.12 * (1.0 - sag * sag) * (r - 0.6)) * 9.0 + hash1(cell + 9.0) * 0.5;
    float across = smoothstep(px * 12.0, 0.0, abs(fract(y) - 0.5)) * step(0.34, hash2d(vec2(cell, floor(y))));
    float bead = pow(0.5 + 0.5 * sin(r * 22.0 + time * 8.0 + floor(turn + 0.5) * 1.9), 8.0);
    hot = line * left * (0.9 + 2.2 * bead) + exp(-abs(at - 1.0) * 46.0) * 1.3 * open;
    light = across * left * 0.34 + exp(-max(r - 1.0, 0.0) * 5.0) * 0.07 * open;
  }
  // A ship has come through: one ring of light leaves the opening.
  float crest = 1.0 + 1.1 * (1.0 - surge);
  light += exp(-pow((r - crest) * 13.0, 2.0)) * surge * surge * 0.8;
  // The surface has a light of its own, and lies in the same plane.
  if (at < 0.97) discard;
  vec3 color = (white * hot + glow * light) * power;
  color *= smoothstep(${RIM_MARGIN.toFixed(2)}, ${(RIM_MARGIN * 0.7).toFixed(2)}, r);
  gl_FragColor = vec4(color, cover * (1.0 - vState.y));
}`;

/** Floats per mouth, in the order in which `PortalSurfaces` writes them. */
export const MOUTH_LAYOUT = {
  place: 4,
  attitude: 4,
  passage: 4,
  exit: 4,
  state: 4,
  tint: 4,
  rippleA: 4,
  rippleB: 4,
} as const;
export type MouthAttribute = keyof typeof MOUTH_LAYOUT;
