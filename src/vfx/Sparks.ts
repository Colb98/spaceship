import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FIRE_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 velocity;
attribute vec4 drift;
attribute vec4 look;
attribute vec4 tint;
varying vec2 vUv;
varying vec4 vColor;
varying vec2 vRatio;
const float SHUTTER = 0.032;
vec3 at(float age, vec3 bend) {
  float travel = velocity.w > 0.001 ? (1.0 - exp(-velocity.w * age)) / velocity.w : age;
  // Hot grains burn unevenly and are pushed about by their own gas.
  vec3 stray = sin(age * (9.0 + 14.0 * fract(look.z * 0.37)) + look.z * vec3(1.0, 1.7, 2.3)) * look.w
    * length(velocity.xyz) * 0.02 * min(age * 6.0, 1.0);
  return velocity.xyz * travel + drift.xyz * age + bend * travel * age + stray;
}
void main() {
  float age = now - origin.w;
  float x = age / drift.w;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vColor = vec4(0.0);
  vRatio = vec2(1.0, 0.0);
  if (!(x >= 0.0 && x < 1.0)) return;
  float seed = look.z;
  vec3 bend = (hash3(seed) - 0.5) * look.w * length(velocity.xyz);
  float before = max(age - SHUTTER, 0.0);
  vec3 head = at(age, bend);
  // The streak is motion as the camera sees it: sparks that fly along with us stay points.
  vec3 tail = at(before, bend) + eyeVelocity * (age - before);
  head += origin.xyz;
  tail += origin.xyz;
  vec3 along = head - tail;
  float len = length(along);
  along = len > 1e-3 ? along / len : eyeUp;
  // Close to the camera a full streak would cross the whole screen.
  float far = max(distance(eye, head), 0.5);
  float longest = far * 0.32;
  if (len > longest) {
    tail = head - along * longest;
    len = longest;
  }
  float shrink = 1.0 - x * x * x;
  float base = look.x * shrink;
  float width = max(base, far * pixel * 0.85);
  vec3 middle = mix(tail, head, position.y * 0.5 + 0.5);
  vec3 side = normalize(cross(along, eye - middle) + vec3(1e-6));
  vec3 p = middle + side * position.x * width + along * position.y * width;
  gl_Position = viewProjection * vec4(p, 1.0);
  vRatio = vec2(width / (len + 2.0 * width), seed);
  float heat = look.y * pow(1.0 - x, 0.85);
  float twinkle = 0.72 + 0.28 * sin(age * (38.0 + 50.0 * hash1(seed)) + seed);
  vec3 fire = heatLight(heat) * 17.0;
  vec3 plain = tint.rgb * pow(1.0 - x, 1.4) * 9.0;
  // Thin sparks keep some of the light they lose by being widened to a pixel.
  float kept = pow(clamp(base / width, 0.0, 1.0), 0.8);
  float spread = 1.0 / (1.0 + 0.25 * len / (width * 6.0));
  vColor = vec4(mix(fire, plain, tint.a) * twinkle * kept * mix(1.0, spread, 0.6)
    * smoothstep(0.6, 3.0, far) * clearTo(head), tint.a);
}`;

const fragmentSource = `
precision highp float;
${MATH_GLSL}
varying vec2 vUv;
varying vec4 vColor;
varying vec2 vRatio;
void main() {
  float ratio = vRatio.x;
  // 1 at the head, 0 at the end of the trail.
  float y = clamp((vUv.y + 1.0 - 2.0 * ratio) / max(2.0 - 4.0 * ratio, 1e-3), 0.0, 1.0);
  float past = max(abs(vUv.y) - (1.0 - 2.0 * ratio), 0.0) / (2.0 * ratio);
  // The trail thins out behind a small round head. A spark that stands still is only the head.
  float isLong = smoothstep(0.45, 0.15, ratio);
  float thin = mix(1.0, 0.16 + 0.62 * y * y, isLong * (1.0 - smoothstep(0.985, 1.0, y) * 0.35));
  float d = length(vec2(vUv.x / thin, past));
  float body = exp(-d * d * 4.5) + 0.12 * max(1.0 - length(vec2(vUv.x, past)), 0.0);
  float grain = 0.72 + 0.56 * noise2(vec2(y * 7.0 + vRatio.y, vRatio.y * 3.0));
  float fade = mix(1.0, y * y * (0.35 + 0.65 * y) * grain, isLong);
  // What lies behind has cooled already.
  vec3 color = vColor.rgb * mix(mix(vec3(0.95, 0.5, 0.2), vec3(1.0), y), vec3(1.0), max(vColor.a, 1.0 - isLong));
  gl_FragColor = vec4(color * body * fade * 1.25 * smoothstep(1.0, 0.85, abs(vUv.x)), 1.0);
}`;

/** Description of the next spark. One instance is reused: set every field that matters. */
export class SparkSpec {
  readonly position = new Vector3();
  /** Slowed down by `drag`. */
  readonly velocity = new Vector3();
  /** Constant speed added on top: that of the ship the spark came from. */
  readonly drift = new Vector3();
  drag = 2;
  life = 0.6;
  /** Half width in metres. */
  width = 0.05;
  /** 1 is white-hot. */
  heat = 1;
  /** How far turbulence bends the path. */
  curl = 0;
  /** Colour of sparks that are not hot metal. */
  readonly tint = new Color3(1, 1, 1);
  /** 0 = cools like fire, 1 = keeps `tint`. */
  tintShare = 0;
}

/** Thin streaks of hot matter: sparks, embers, droplets, glitter. */
export class Sparks {
  readonly spec = new SparkSpec();
  readonly batch: ParticleBatch<'origin' | 'velocity' | 'drift' | 'look' | 'tint'>;
  private seed = 1;

  constructor(frame: VfxFrame, capacity: number) {
    const material = frame.createMaterial('sparks', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'velocity', 'drift', 'look', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
    });
    this.batch = new ParticleBatch(
      'sparks',
      capacity,
      { origin: 4, velocity: 4, drift: 4, look: 4, tint: 4 },
      material,
      frame.scene,
    );
    this.batch.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.batch.quads.mesh.alphaIndex = EFFECT_ORDER.glows;
  }

  /** Adds the spark described by `spec`, born at simulation time `birth`. */
  emit(birth: number): void {
    const { spec, batch } = this;
    const { data } = batch.quads;
    const i = batch.allocate(birth + spec.life);
    data[i] = spec.position.x;
    data[i + 1] = spec.position.y;
    data[i + 2] = spec.position.z;
    data[i + 3] = birth;
    data[i + 4] = spec.velocity.x;
    data[i + 5] = spec.velocity.y;
    data[i + 6] = spec.velocity.z;
    data[i + 7] = spec.drag;
    data[i + 8] = spec.drift.x;
    data[i + 9] = spec.drift.y;
    data[i + 10] = spec.drift.z;
    data[i + 11] = spec.life;
    data[i + 12] = spec.width;
    data[i + 13] = spec.heat;
    data[i + 14] = this.seed;
    data[i + 15] = spec.curl;
    data[i + 16] = spec.tint.r;
    data[i + 17] = spec.tint.g;
    data[i + 18] = spec.tint.b;
    data[i + 19] = spec.tintShare;
    this.seed = (this.seed % 977) + 1;
  }
}

/** Metres covered after `age` seconds per metre per second of launch speed. */
export function travelled(age: number, drag: number): number {
  return drag > 0.001 ? (1 - Math.exp(-drag * age)) / drag : age;
}
