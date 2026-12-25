import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { MATH_GLSL } from './glsl';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 32;

/** What a ball of energy looks like. The numbers are used by the shader. */
export const ShellKind = {
  /** Search pulse: a thin skin with a fine grid that draws the outline of what it crosses. */
  Pulse: 0,
  /** Discharge: a web of lightning on the skin. */
  Discharge: 1,
  /** Border of a jammed area: torn bands of static, seen only from close by. */
  Static: 2,
  /** Plain skin of light, brightest at its rim. */
  Skin: 3,
} as const;
export type ShellKind = (typeof ShellKind)[keyof typeof ShellKind];

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
/** Thin line where \`x\` passes a whole number; \`px\` is the width of a pixel in the same units. */
float grid(float x, float px, float width) {
  float d = abs(fract(x - 0.5) - 0.5);
  return smoothstep((width + 1.0) * px, width * px * 0.5, d) * smoothstep(0.3, 0.06, px);
}
/** Light of the skin at a point \`p\` on it, seen at distance \`t\`. */
float skin(vec3 p, vec3 way, float radius, float t, float kind, float x) {
  vec3 n = p / radius;
  float cosine = abs(dot(n, way));
  // The line of sight stays longest inside the skin where it only touches it.
  float limb = pow(1.0 - cosine, 3.0);
  if (kind < 0.5) {
    float wisps = textureLod(volumeNoise, p / 420.0 + vSeed, 0.0).r;
    float high = asin(clamp(n.z, -1.0, 1.0)) * 7.6394;
    float around = atan(n.y, n.x) * 7.6394;
    float px = t * pixel / radius * 7.6394;
    float lines = grid(high, px, 0.8) + grid(around, px / max(cos(high / 7.6394), 0.05), 0.8)
      * smoothstep(0.98, 0.85, abs(n.z));
    // The circle around the ship is what the eye follows outwards.
    float girdle = exp(-pow(high / max(px * 2.2, 0.05), 2.0));
    float young = (1.0 - x) * (1.0 - x);
    return limb * wisps * 1.8 + lines * 0.09 * young + girdle * 0.34 * young + wisps * wisps * 0.12;
  }
  if (kind < 1.5) {
    vec3 q = n * 1.1 + vSeed;
    float beat = floor(now * 18.0) * 0.013;
    vec4 a = textureLod(volumeNoise, q * 0.7 + beat, 0.0);
    vec4 b = textureLod(volumeNoise, q * 1.9 + beat * 2.0, 0.0);
    // Threads run where smooth noise crosses its middle, and only in patches of the skin.
    float thread = 0.012 / (abs(a.b - 0.5 + (b.b - 0.5) * 0.3) + 0.006) * smoothstep(0.5, 0.72, a.r);
    float hair = 0.006 / (abs(b.b - 0.5) + 0.006) * smoothstep(0.52, 0.7, a.g);
    return thread * 0.75 + hair * 0.35 + limb * 0.5 + 0.012;
  }
  if (kind < 2.5) {
    // Bands of snow slide over the border and tear.
    float close = smoothstep(620.0, 90.0, t);
    vec3 cell = floor(p / vec3(17.0, 17.0, 2.1));
    float snow = step(0.86, hash3d(cell + floor(now * 14.0) * 7.0));
    float band = smoothstep(0.35, 0.9, sin(p.z * 0.045 + now * 1.6 + 3.0 * sin(p.x * 0.01 + now * 0.4)));
    float tear = step(0.55, hash1(floor(p.z / 11.0) + floor(now * 5.0) * 13.0));
    float px = t * pixel / 26.0;
    float lines = grid(p.z / 26.0 - now * 0.25, px, 1.0);
    return (snow * (0.07 + 0.4 * band * tear) + lines * 0.16 * tear) * close + limb * limb * 0.4;
  }
  float cloud = textureLod(volumeNoise, n * 0.7 + vSeed + now * 0.05, 0.0).r;
  return limb * (0.8 + 1.4 * cloud) + 0.012 * cloud;
}
void main() {
  Ray ray = volumeRay();
  float radius = vTint.w;
  float kind = vExtent.w;
  float x = vState.x;
  float power = vState.y;
  float trail = vState.z;
  float b = dot(ray.from, ray.way);
  float c = dot(ray.from, ray.from) - radius * radius;
  float h = b * b - c;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = -b - h;
  float t1 = -b + h;
  float light = 0.0;
  // Where the skin meets something solid it melts into it instead of ending in a line.
  float soft = max(radius * 0.02, 1.5);
  if (t0 > 0.0) {
    light += skin(ray.from + ray.way * t0, ray.way, radius, t0, kind, x)
      * smoothstep(-soft, soft, ray.end - t0) * smoothstep(2.0, 14.0, t0);
  }
  if (t1 > 0.0) {
    light += skin(ray.from + ray.way * t1, ray.way, radius, t1, kind, x)
      * smoothstep(-soft, soft, ray.end - t1) * 0.7;
  }
  vec3 color = vTint.rgb * light;
  if (trail > 0.0 && ray.end < 1e8) {
    // Solid things light up as the front runs over them, and keep a fading echo of it.
    vec3 q = ray.from + ray.way * ray.end;
    float behind = radius - length(q);
    float front = exp(-abs(behind) / (trail * 0.045 + 0.4));
    float echo = step(0.0, behind) * exp(-behind / trail);
    float px = ray.end * pixel;
    float rings = grid(length(q) / 7.0, px / 7.0, 1.0);
    color += vTint.rgb * (front * 6.0 + echo * echo * (0.4 + 2.4 * rings));
  }
  gl_FragColor = vec4(color * power, 1.0);
}`;

/** Balls of energy, worked out exactly along each line of sight: right from inside as well. */
export class Shells {
  private readonly boxes: VolumeBoxes;

  constructor(frame: VfxFrame, noise: BaseTexture) {
    this.boxes = new VolumeBoxes(
      frame,
      'shells',
      CAPACITY,
      fragmentSource,
      Constants.ALPHA_ONEONE,
      EFFECT_ORDER.shields,
      { samplers: ['volumeNoise'] },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
  }

  /** Some shell of this frame draws the outline of what it crosses. */
  hasTrail = false;

  begin(): void {
    this.hasTrail = false;
    this.boxes.begin();
  }

  /**
   * For this frame only. `x` is the share of its life that is over, `trail` the metres behind
   * the front in which solid things keep glowing; 0 leaves them dark.
   */
  add(
    kind: ShellKind,
    position: Vector3,
    radius: number,
    color: Color3,
    power: number,
    x = 0,
    trail = 0,
    seed = 0.37,
  ): void {
    if (power <= 0.001 || radius <= 0) return;
    this.hasTrail ||= trail > 0;
    this.boxes.add(
      position,
      UP,
      seed,
      radius,
      -radius,
      radius,
      kind,
      color,
      radius,
      x,
      power,
      trail,
      0,
    );
  }

  end(): void {
    this.boxes.end();
  }

  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }
}

const UP = new Vector3(0, 1, 0);
