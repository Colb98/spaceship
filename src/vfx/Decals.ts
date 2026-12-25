import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FIRE_GLSL, MATH_GLSL } from './glsl';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 48;
const DecalKind = { Scorch: 0, Heat: 1 } as const;

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
void main() {
  Ray ray = volumeRay();
  // The place on the hull behind this pixel, in the frame of the mark.
  if (ray.end > 1e8) discard;
  vec3 p = ray.from + ray.way * ray.end;
  float kind = vExtent.w;
  float deep = vExtent.z;
  if (abs(p.z) > deep) discard;
  float level = 1.0 - smoothstep(deep * 0.55, deep, abs(p.z));
  if (kind < 0.5) {
    float radius = vTint.w;
    float age = vState.x;
    float left = vState.y;
    float c = cos(vState.z);
    float s = sin(vState.z);
    vec2 q = vec2(p.x * c + p.y * s, p.y * c - p.x * s) / radius;
    float r = length(q);
    if (r > 1.0) discard;
    vec4 wide = textureLod(volumeNoise, vec3(q * 0.32, vSeed), 0.0);
    vec4 fine = textureLod(volumeNoise, vec3(q * 1.1, vSeed + 0.4), 0.0);
    // Soot in rays from the point of impact, and a pit of bare, molten metal in the middle.
    float a = atan(q.y, q.x);
    float rays = textureLod(volumeNoise, vec3(cos(a) * 0.55, sin(a) * 0.55, vSeed + r * 0.12), 0.0).r;
    float soot = smoothstep(1.0, 0.38, r + (0.52 - rays) * 1.1 + (0.45 - fine.r) * 0.4);
    float pit = smoothstep(0.36, 0.2, r + (wide.b - 0.5) * 0.3);
    float ember = heat1(age) * smoothstep(0.62, 0.1, r + (fine.r - 0.5) * 0.7);
    float edge = exp(-pow((r - 0.27 + (wide.b - 0.5) * 0.3) * 13.0, 2.0)) * exp(-age * 0.42);
    vec3 glow = heatLight(clamp(ember + edge * 0.62, 0.0, 1.15)) * 7.0;
    float cover = clamp(soot * 0.92, 0.0, 0.93) * level * left;
    vec3 ground = mix(vec3(0.003), vec3(0.016, 0.015, 0.014), pit);
    gl_FragColor = vec4(ground * cover + glow * level, cover) * vClear;
    return;
  }
  // Heated plate: the metal shines from inside, unevenly, and most in its joints.
  vec2 half2 = vState.zw;
  vec2 to = half2 - abs(p.xy);
  float inside = smoothstep(-1.5, 5.0, min(to.x, to.y));
  if (inside <= 0.0) discard;
  float power = vState.x;
  vec3 q = p / 62.0 + vSeed;
  vec4 wide = textureLod(volumeNoise, q + vec3(0.0, now * 0.02, 0.0), 0.0);
  vec4 fine = textureLod(volumeNoise, q * 4.3, 0.0);
  float beat = 0.9 + 0.1 * sin(now * 5.0 + vSeed * 9.0);
  float glow = power * beat * (0.62 + 0.4 * wide.r + 0.22 * smoothstep(0.75, 1.0, fine.a) - 0.18 * fine.g);
  vec3 light = heatLight(clamp(glow, 0.0, 1.1)) * 4.6;
  gl_FragColor = vec4(light * inside * level, 0.35 * power * inside * level) * vClear;
}`.replace(
  'void main() {',
  'float heat1(float age) { return 1.05 * exp(-age * 1.5); }\nvoid main() {',
);

/**
 * Marks that lie on whatever solid surface is inside of their box, found through the depth of
 * the scene. They need no knowledge of the model, but show nothing at the low quality level.
 */
export class Decals {
  private readonly boxes: VolumeBoxes;

  constructor(frame: VfxFrame, noise: BaseTexture) {
    this.boxes = new VolumeBoxes(
      frame,
      'decals',
      CAPACITY,
      fragmentSource,
      Constants.ALPHA_PREMULTIPLIED,
      EFFECT_ORDER.decals,
      { samplers: ['volumeNoise'] },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
  }

  begin(): void {
    this.boxes.begin();
  }

  /** Burn mark. `turn` keeps it fixed to a hull that rolls, `left` fades it out at the end. */
  scorch(
    position: Vector3,
    normal: Vector3,
    radius: number,
    age: number,
    left: number,
    turn: number,
    seed: number,
  ): void {
    // The hull curves away under a mark: deep enough to follow it, too thin to reach the far side.
    const deep = radius * 0.75 + 0.25;
    this.boxes.add(
      position,
      normal,
      seed,
      radius,
      -deep,
      deep,
      DecalKind.Scorch,
      DARK,
      radius,
      age,
      left,
      turn,
      0,
    );
  }

  /** Glowing metal within a box of the given half extents. `forward` is its z axis, y is up. */
  heat(
    position: Vector3,
    forward: Vector3,
    halfX: number,
    halfY: number,
    halfZ: number,
    power: number,
    seed: number,
  ): void {
    if (power <= 0.01) return;
    this.boxes.add(
      position,
      forward,
      seed,
      Math.max(halfX, halfY) + 2,
      -halfZ,
      halfZ,
      DecalKind.Heat,
      DARK,
      1,
      power,
      0,
      halfX,
      halfY,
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

const DARK = { r: 0, g: 0, b: 0 };
