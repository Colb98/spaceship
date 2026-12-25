import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

/** Channels side by side that carry the current, and side arms that die out in the air. */
const STRANDS = 3;
const ARMS = 9;
const STRAND_PIECES = 40;
const ARM_PIECES = 12;

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
${MATH_GLSL}
/** side of the band, place along it from 0 to 1, number of the channel */
attribute vec3 position;
attribute vec4 origin;
attribute vec4 goal;
attribute vec4 look;
attribute vec4 tint;
attribute vec4 bend;
attribute vec4 drift;
varying vec2 vPlace;
varying vec4 vShape;
varying vec4 vState;
varying vec3 vColor;
varying float vView;

/** Large bends of a channel. The small kinks are drawn by the pixel shader. */
vec2 sweep(float t, float seed) {
  float i = floor(t);
  float f = t - i;
  f = mix(f, f * f * (3.0 - 2.0 * f), 0.75);
  return mix(hash3(i * 1.7 + seed).xy, hash3((i + 1.0) * 1.7 + seed).xy, f) - 0.5;
}
vec2 path(float t, float seed, float grain, float beat) {
  return sweep(t * grain * 0.24, seed) * 1.15 + sweep(t * grain * 0.63, seed + 31.0) * 0.6
    + sweep(t * grain * 1.5, seed + 57.0 + beat * 3.0) * 0.2;
}
vec3 pointOn(float t, float number, float seed, float grain, float beat, vec3 u, vec3 v) {
  float hold = smoothstep(0.0, 0.09, t) * smoothstep(1.0, 0.91, t);
  vec2 main = path(t, seed, grain, beat);
  if (number > 0.5 && number < ${STRANDS.toFixed(1)}) {
    // Other channels twine around the first one and meet it again and again.
    float twine = 0.5 + 0.5 * sin(t * grain * 0.9 + number * 2.1 + seed);
    main = mix(main, path(t, seed + number * 17.0, grain, beat), 0.25 + 0.75 * twine);
  }
  vec2 off = main * hold * goal.w;
  // An arc that crawls over a hull bows away from it.
  return mix(origin.xyz, goal.xyz, t) + bend.xyz * (4.0 * t * (1.0 - t)) + u * off.x + v * off.y;
}
void main() {
  float age = now - origin.w;
  float life = look.x;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vPlace = vec2(0.0);
  vShape = vec4(1.0);
  vState = vec4(0.0);
  vColor = vec3(0.0);
  vView = 0.0;
  if (!(age >= 0.0 && age < life)) return;
  float number = position.z;
  float t = position.y;
  float seed = look.z;
  vec3 span = goal.xyz - origin.xyz;
  float len = max(length(span), 0.01);
  vec3 dir = span / len;
  vec3 u = normalize(cross(dir, abs(dir.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 v = cross(dir, u);
  // Bends in proportion to the way, but never finer than the pieces of the band.
  float grain = clamp(len / max(goal.w * 1.6, 0.3), 4.0, 20.0);
  // Real strokes run down the same channel several times within a blink.
  float ticks = age * 19.0 + fract(seed * 0.73);
  float beat = floor(ticks);
  float since = fract(ticks) / 19.0;
  if (beat < 0.5) since = age;
  float x = age / life;
  float width = look.y;
  float rough = min(goal.w * 0.17, len * 0.035);
  float light = 1.0;
  float reach = len;
  float place = seed;
  vec3 p;
  vec3 ahead;
  float step1 = 0.9 / ${STRAND_PIECES.toFixed(1)};
  if (number < ${STRANDS.toFixed(1)}) {
    // A channel that carries nothing in this stroke is not drawn at all.
    if (number > 0.5 && hash1(seed + number * 5.0 + beat * 1.7) < 0.5) return;
    p = pointOn(t, number, seed, grain, beat, u, v);
    ahead = pointOn(min(t + step1, 1.0), number, seed, grain, beat, u, v)
      - pointOn(max(t - step1, 0.0), number, seed, grain, beat, u, v);
    if (number > 0.5) {
      light = 0.5;
      width *= 0.42;
      place += number * 11.0;
    }
    // The head of the stroke crosses the gap in a few hundredths of a second.
    light *= smoothstep(0.0, 0.05, age / 0.04 - t);
  } else {
    float arm = number - ${STRANDS.toFixed(1)};
    // Every stroke tries other side arms.
    vec3 dice = hash3(seed + arm * 9.7 + beat * 4.3);
    // Side arms belong to the first strokes: later ones know their way.
    if (dice.y * 0.75 > exp(-beat * 0.45) || look.w < 0.01) return;
    float root = 0.05 + 0.88 * (arm + dice.x) / ${ARMS.toFixed(1)};
    vec3 base = pointOn(root, 0.0, seed, grain, beat, u, v);
    float turn = dice.y * 6.2831853;
    vec3 out3 = normalize(dir * mix(0.3, 1.2, dice.z) + (u * cos(turn) + v * sin(turn)));
    reach = min(len * mix(0.07, 0.24, dice.z), goal.w * mix(1.6, 6.0, dice.x)) * look.w + 0.01;
    vec3 a = normalize(cross(out3, dir) + vec3(1e-4));
    vec3 b = cross(out3, a);
    float own = seed + arm * 13.0 + beat * 2.0;
    vec2 off = path(t, own, 6.0, beat) * reach * 0.4 * t;
    vec2 off2 = path(t + 0.04, own, 6.0, beat) * reach * 0.4 * (t + 0.04);
    p = base + out3 * reach * t + a * off.x + b * off.y;
    ahead = out3 * reach * 0.04 + a * (off2.x - off.x) + b * (off2.y - off.y);
    light = 0.62 * smoothstep(0.0, 0.1, age / 0.05 - t);
    width *= 0.45;
    rough = min(rough, reach * 0.07);
    place = own;
  }
  p += drift.xyz * age;
  // Light of one stroke: up at once, then the channel cools. The last ones are weaker.
  float power = 0.45 + 0.75 * hash1(seed + beat * 3.1);
  float stroke = power * (exp(-since * 48.0) + 0.24 * exp(-since * 9.0));
  light *= stroke * (1.0 - x * x);
  vec3 toEye = eye - p;
  float far = length(toEye);
  float px = far * pixel;
  vec3 way = normalize(ahead + vec3(1e-6));
  vec3 across = cross(way, toEye / max(far, 1e-3));
  // Seen from its end a band has no side to turn to the eye.
  light *= smoothstep(0.14, 0.55, length(across));
  float halo = max(width, px * 0.8) * 11.0 + rough * 2.1;
  halo *= mix(0.2, 1.0, smoothstep(0.1, 0.6, length(across)));
  vec3 q = p + normalize(across + vec3(1e-6)) * position.x * halo;
  gl_Position = viewProjection * vec4(q, 1.0);
  vPlace = vec2(position.x * halo, t * reach);
  vShape = vec4(width, rough, reach, px);
  vState = vec4(place, beat, halo, number < ${STRANDS.toFixed(1)} ? 0.0 : 1.0);
  vView = dot(p - eye, eyeForward);
  // Clouds light up with it, so a bolt is never quite lost in them. Next to the eye it fades:
  // a strong one would only be a white picture there.
  vColor = tint.rgb * light * mix(0.3, 1.0, clearTo(p))
    * smoothstep(0.5, 3.0 + look.y * 60.0 + rough * 2.5, far);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
${MATH_GLSL}
/** across and along the channel, metres */
varying vec2 vPlace;
/** half width of the channel, size of its kinks, its length, width of a pixel: metres */
varying vec4 vShape;
/** seed, number of the stroke, half width of the band, 1 for arms that end in the air */
varying vec4 vState;
varying vec3 vColor;
varying float vView;

/**
 * x: way off the middle, y: slope. Kinks within kinks, down to the size of a pixel. \`large\` is
 * the way without the small ones.
 */
vec2 kinks(float s, float seed, float size, float beat, int octaves, out float large) {
  float rate = 0.3 / size;
  float reach = size * 1.35;
  vec2 sum = vec2(0.0);
  large = 0.0;
  for (int k = 0; k < 6; k++) {
    if (k >= octaves) break;
    float shown = 1.0 - smoothstep(0.12, 0.45, vShape.w * rate);
    if (shown <= 0.0) break;
    float x = s * rate + seed;
    float i = floor(x);
    float f = x - i;
    // Large kinks stay where they are from stroke to stroke, small ones never do.
    float own = seed * 3.7 + float(k) * 19.0 + (k > 1 ? beat * 5.0 : 0.0);
    float a = hash1(i * 1.37 + own);
    float b = hash1((i + 1.0) * 1.37 + own);
    float bent = mix(f, f * f * (3.0 - 2.0 * f), 0.45);
    sum += vec2(mix(a, b, bent) - 0.5, (b - a) * rate * mix(1.0, 6.0 * f * (1.0 - f), 0.45))
      * reach * shown;
    if (k < 2) large = sum.x;
    rate *= 2.3;
    reach *= 0.47;
  }
  return sum;
}
/** Light of one thread at the distance \`d\`: a hot core in a sheath of glowing gas. */
vec2 thread(float d, float width) {
  float w = max(width, vShape.w * 0.6);
  float x = d / w;
  // Thin threads keep part of the light they lose by being widened to a pixel.
  float kept = pow(width / w, 0.6);
  return vec2(exp(-x * x * 1.4), 1.0 / (1.0 + x * x * 0.42)) * kept;
}
/** Uneven from place to place, 0 to 1. */
float uneven(float x, float seed) {
  float i = floor(x);
  float f = x - i;
  return mix(hash1(i * 1.7 + seed), hash1((i + 1.0) * 1.7 + seed), f * f * (3.0 - 2.0 * f));
}
void main() {
  if (vColor.b + vColor.r < 0.004) discard;
  float s = vPlace.y;
  float size = vShape.y;
  float seed = vState.x;
  float beat = vState.y;
  float isArm = vState.w;
  float left = vShape.z - s;
  // Both ends are held: the kinks must not miss the point that the arc has struck.
  float hold = smoothstep(0.0, size * 5.0, s) * mix(smoothstep(0.0, size * 5.0, left), 1.0, isArm);
  float large;
  vec2 bent = kinks(s, seed, size, beat, 6, large) * hold;
  float d = abs(vPlace.x - bent.x) / sqrt(1.0 + min(bent.y * bent.y, 1.6));
  // The glow is too soft to follow the small kinks; on a bend they would draw rays into it.
  float wide = vPlace.x * vPlace.x;
  float away2 = vPlace.x - large * hold * exp(-wide / (size * size * 26.0));
  // Pinched here, swollen there, and brighter where it is pinched.
  float swell = uneven(s * 0.55 / size, seed + beat * 3.0) * 0.65
    + uneven(s * 2.1 / size, seed + beat * 7.0) * 0.35;
  float width = vShape.x * (0.3 + 0.95 * swell) * mix(1.0, smoothstep(0.0, 0.7, left / vShape.z), isArm);
  vec2 light = vec2(thread(d, width).x * (1.35 - 0.75 * swell), thread(away2, vShape.x * 0.75).y);
  // Hair-thin side channels leave the main one, run beside it and die out.
  float cell = size * 9.0;
  for (int k = 0; k < 3; k++) {
    if (isArm > 0.5) break;
    float shift = s / cell + float(k) * 0.37 + hash1(seed + float(k) * 3.0);
    float i = floor(shift);
    float q = shift - i;
    float key = i * 7.3 + float(k) * 31.0 + seed + beat * 2.7;
    vec3 dice = hash3(key);
    if (dice.x > 0.62) continue;
    float side = dice.y < 0.5 ? -1.0 : 1.0;
    float away = side * size * mix(0.7, 2.1, dice.z) * sqrt(q) * (1.0 - 0.35 * q);
    float aside = vPlace.x - bent.x - away * hold;
    if (abs(aside) > size * 0.75) continue;
    float rest;
    vec2 own = kinks(s, key, size * 0.6, 0.0, 4, rest) * smoothstep(0.0, 0.12, q);
    float gap = abs(aside - own.x * hold);
    gap /= sqrt(1.0 + own.y * own.y);
    light.x += thread(gap, vShape.x * 0.17).x * pow(1.0 - q, 1.4) * smoothstep(0.0, 0.03, q) * 0.75;
  }
  float edge = max(1.0 - abs(vPlace.x) / vState.z, 0.0);
  float tail = mix(1.0, smoothstep(0.0, 0.55, left / vShape.z), isArm);
  // The gas around the channel glows too, and dies out before the border of the band.
  float air = 1.0 / (1.0 + away2 * away2 / (vShape.x * vShape.x * 9.0 + size * size * 0.05));
  float behind = sceneDistance() - vView;
  float soft = vShape.x * 1.5 + 0.02;
  float seen = smoothstep(-soft, soft * 0.4, behind);
  // What stands close behind the arc is lit by it.
  float gap2 = (away2 * away2 + max(behind, 0.0) * max(behind, 0.0)) / (vState.z * vState.z * 0.16);
  float lit = behind < 1e8 ? 0.3 / (1.0 + gap2 * gap2 * 3.0) : 0.0;
  vec3 white = vec3(dot(vColor, vec3(0.34, 0.4, 0.34)));
  vec3 color = mix(vColor, white * 1.5, 0.68) * light.x * 2.1
    + vColor * (light.y * 0.62 + (air * 0.16 + lit) * edge) * edge;
  gl_FragColor = vec4(color * seen * tail, 1.0);
}`;

/** Description of the next bolt. One instance is reused: set every field that matters. */
export class BoltSpec {
  readonly from = new Vector3();
  readonly to = new Vector3();
  /** Half width of the main channel in metres. */
  width = 0.5;
  /** How far the channels stray from the straight line, metres. */
  wander = 6;
  /** 0 to 1: how far side arms reach out. */
  arms = 1;
  life = 0.35;
  /** Linear light. */
  readonly tint = new Color3(5, 8, 16);
  /** Bows the middle of the way aside, metres. Back to nothing after each `emit`. */
  readonly bend = new Vector3();
  /** Speed of what the bolt hangs on. Back to nothing after each `emit`. */
  readonly drift = new Vector3();
}

/**
 * Lightning from one point to another. The bands follow the large bends; the channel in them, its
 * kinks and its side channels are worked out for each pixel, so it stays sharp from close by.
 */
export class Lightning {
  readonly spec = new BoltSpec();
  readonly batch: ParticleBatch<'origin' | 'goal' | 'look' | 'tint' | 'bend' | 'drift'>;
  private seed = 1;

  constructor(
    private readonly frame: VfxFrame,
    capacity: number,
  ) {
    const material = frame.createMaterial('lightning', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'goal', 'look', 'tint', 'bend', 'drift'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.batch = new ParticleBatch(
      'lightning',
      capacity,
      { origin: 4, goal: 4, look: 4, tint: 4, bend: 4, drift: 4 },
      material,
      frame.scene,
      createChannels(),
    );
    this.batch.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.batch.quads.mesh.alphaIndex = EFFECT_ORDER.beams;
  }

  /** Adds the bolt described by `spec`, born at simulation time `birth`. */
  emit(birth: number): void {
    const { spec, batch } = this;
    const { data } = batch.quads;
    // Fewer flashes: the arcs stay, but they only glow.
    const glare = 0.35 + 0.65 * this.frame.glare;
    const i = batch.allocate(birth + spec.life);
    data[i] = spec.from.x;
    data[i + 1] = spec.from.y;
    data[i + 2] = spec.from.z;
    data[i + 3] = birth;
    data[i + 4] = spec.to.x;
    data[i + 5] = spec.to.y;
    data[i + 6] = spec.to.z;
    data[i + 7] = spec.wander;
    data[i + 8] = spec.life;
    data[i + 9] = spec.width;
    data[i + 10] = this.seed * 1.37;
    data[i + 11] = spec.arms;
    data[i + 12] = spec.tint.r * glare;
    data[i + 13] = spec.tint.g * glare;
    data[i + 14] = spec.tint.b * glare;
    data[i + 15] = 0;
    data[i + 16] = spec.bend.x;
    data[i + 17] = spec.bend.y;
    data[i + 18] = spec.bend.z;
    data[i + 19] = 0;
    data[i + 20] = spec.drift.x;
    data[i + 21] = spec.drift.y;
    data[i + 22] = spec.drift.z;
    data[i + 23] = 0;
    spec.bend.setAll(0);
    spec.drift.setAll(0);
    this.seed = (this.seed % 613) + 1;
  }
}

/** Flat bands, one per channel. The shader puts them in place. */
function createChannels(): VertexData {
  const positions: number[] = [];
  const indices: number[] = [];
  const add = (channel: number, pieces: number): void => {
    const first = positions.length / 3;
    for (let i = 0; i <= pieces; i++) {
      positions.push(-1, i / pieces, channel, 1, i / pieces, channel);
      if (i === pieces) continue;
      const k = first + i * 2;
      indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  };
  for (let i = 0; i < STRANDS; i++) add(i, STRAND_PIECES);
  for (let i = 0; i < ARMS; i++) add(STRANDS + i, ARM_PIECES);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  return data;
}
