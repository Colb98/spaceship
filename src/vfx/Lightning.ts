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
const STRAND_PIECES = 56;
const ARM_PIECES = 14;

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
varying vec2 vUv;
varying vec3 vColor;
varying float vSharp;
varying float vView;
varying float vSoft;

/** Kinks instead of waves: straight pieces between random points. */
vec2 kink(float t, float seed) {
  float i = floor(t);
  float f = t - i;
  vec2 a = hash3(i * 1.7 + seed).xy;
  vec2 b = hash3((i + 1.0) * 1.7 + seed).xy;
  return mix(a, b, f) - 0.5;
}
/** Way off the straight line, in units of the wander. \`beat\` reshapes only the fine kinks. */
vec2 path(float t, float seed, float grain, float beat) {
  vec2 p = kink(t * grain * 0.22, seed) * 1.1;
  p += kink(t * grain * 0.61, seed + 31.0) * 0.62;
  p += kink(t * grain * 1.7, seed + 57.0 + beat * 3.0) * 0.32;
  p += kink(t * grain * 4.1, seed + 83.0 + beat * 7.0) * 0.15;
  return p;
}
vec3 pointOn(float t, float number, float seed, float grain, float beat, vec3 u, vec3 v) {
  float hold = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.95, t);
  float wander = goal.w;
  vec2 main = path(t, seed, grain, beat);
  if (number > 0.5 && number < ${STRANDS.toFixed(1)}) {
    // Other channels twine around the first one and meet it again and again.
    float twine = 0.5 + 0.5 * sin(t * grain * 0.9 + number * 2.1 + seed);
    main = mix(main, path(t, seed + number * 17.0, grain, beat), 0.25 + 0.75 * twine);
  }
  vec2 off = main * hold * wander;
  return mix(origin.xyz, goal.xyz, t) + u * off.x + v * off.y;
}
void main() {
  float age = now - origin.w;
  float life = look.x;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = vec2(0.0);
  vColor = vec3(0.0);
  vSharp = 0.0;
  vView = 0.0;
  vSoft = 1.0;
  if (!(age >= 0.0 && age < life)) return;
  float number = position.z;
  float t = position.y;
  float seed = look.z;
  vec3 span = goal.xyz - origin.xyz;
  float len = max(length(span), 0.01);
  vec3 dir = span / len;
  vec3 u = normalize(cross(dir, abs(dir.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 v = cross(dir, u);
  // Kinks in proportion to the thickness, but never finer than the pieces of the band.
  float grain = clamp(len / max(goal.w * 1.6, 0.4), 5.0, 26.0);
  // Real strokes run down the same channel several times within a blink.
  float beat = floor(age * 17.0);
  float since = fract(age * 17.0);
  float x = age / life;
  float width = look.y;
  float light;
  vec3 p;
  vec3 ahead;
  float step1 = 0.5 / ${STRAND_PIECES.toFixed(1)};
  if (number < ${STRANDS.toFixed(1)}) {
    p = pointOn(t, number, seed, grain, beat, u, v);
    ahead = pointOn(min(t + step1, 1.0), number, seed, grain, beat, u, v)
      - pointOn(max(t - step1, 0.0), number, seed, grain, beat, u, v);
    light = number < 0.5 ? 1.0 : 0.42 * step(0.25, hash1(seed + number * 5.0 + beat));
    width *= number < 0.5 ? 1.0 : 0.5;
    // The head of the stroke crosses the gap in a few hundredths of a second.
    light *= smoothstep(0.0, 0.03, age / 0.045 - t);
  } else {
    float arm = number - ${STRANDS.toFixed(1)};
    vec3 dice = hash3(seed + arm * 9.7);
    float root = 0.06 + 0.86 * (arm + dice.x) / ${ARMS.toFixed(1)};
    vec3 base = pointOn(root, 0.0, seed, grain, beat, u, v);
    float turn = dice.y * 6.2831853;
    vec3 out3 = normalize(dir * mix(0.5, 1.3, dice.z) + (u * cos(turn) + v * sin(turn)));
    float reach = min(len * mix(0.06, 0.2, dice.z), goal.w * mix(3.0, 9.0, dice.x)) * look.w;
    vec3 a = normalize(cross(out3, dir) + vec3(1e-4));
    vec3 b = cross(out3, a);
    vec2 off = path(t, seed + arm * 13.0, 9.0, beat) * reach * 0.34 * t;
    vec2 off2 = path(t + 0.03, seed + arm * 13.0, 9.0, beat) * reach * 0.34 * (t + 0.03);
    p = base + out3 * reach * t + a * off.x + b * off.y;
    ahead = out3 * reach * 0.03 + a * (off2.x - off.x) + b * (off2.y - off.y);
    // Side arms only light up in the first strokes.
    light = 0.6 * (1.0 - t) * step(dice.y * 0.55, exp(-beat * 0.6)) * exp(-x * 2.5)
      * step(0.01, look.w);
    width *= 0.42 * (1.0 - 0.7 * t);
  }
  float stroke = exp(-since * 2.6) * (0.5 + 0.5 * hash1(seed + beat * 3.1));
  light *= mix(stroke, 1.0, smoothstep(0.05, 0.0, age)) * pow(1.0 - x, 0.8);
  vec3 toEye = eye - p;
  float far = length(toEye);
  float thin = max(width, far * pixel * 0.9);
  // Thin channels keep part of the light they lose by being widened to a pixel.
  light *= pow(width / thin, 0.55);
  // The band is much wider than the channel: the rest of it is the glow of the air.
  float halo = 11.0;
  vec3 side = normalize(cross(ahead, toEye) + vec3(1e-6));
  vec3 q = p + side * position.x * thin * halo;
  gl_Position = viewProjection * vec4(q, 1.0);
  vUv = vec2(position.x * halo, t);
  vSharp = number < 0.5 ? 1.0 : 0.6;
  vView = dot(p - eye, eyeForward);
  vSoft = thin * 2.0;
  // Clouds light up with it, so a bolt is never quite lost in them. Next to the eye it fades:
  // a strong one would only be a white picture there.
  vColor = tint.rgb * light * mix(0.3, 1.0, clearTo(p)) 
    * smoothstep(1.0, 5.0 + look.y * 90.0, far);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
varying vec2 vUv;
varying vec3 vColor;
varying float vSharp;
varying float vView;
varying float vSoft;
void main() {
  float d = abs(vUv.x);
  float core = exp(-d * d * 1.6);
  float edge = max(1.0 - d / 11.0, 0.0);
  float air = edge * edge / (1.0 + d * d * 0.55);
  float seen = smoothstep(-vSoft, vSoft * 0.5, sceneDistance() - vView);
  vec3 white = vec3(dot(vColor, vec3(0.3, 0.4, 0.3)));
  vec3 color = mix(vColor, white * 1.5, 0.75) * core * 2.4 * vSharp + vColor * air * 0.55;
  gl_FragColor = vec4(color * seen, 1.0);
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
}

/** Lightning from one point to another, drawn as kinked, branching channels that flicker. */
export class Lightning {
  readonly spec = new BoltSpec();
  readonly batch: ParticleBatch<'origin' | 'goal' | 'look' | 'tint'>;
  private seed = 1;

  constructor(frame: VfxFrame, capacity: number) {
    const material = frame.createMaterial('lightning', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'goal', 'look', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.batch = new ParticleBatch(
      'lightning',
      capacity,
      { origin: 4, goal: 4, look: 4, tint: 4 },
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
    data[i + 12] = spec.tint.r;
    data[i + 13] = spec.tint.g;
    data[i + 14] = spec.tint.b;
    data[i + 15] = 0;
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
