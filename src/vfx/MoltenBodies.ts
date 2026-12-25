import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FIRE_GLSL, MATH_GLSL } from './glsl';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 24;

export const MoltenKind = {
  /** Round sheet of liquid metal with a thick, bright rim. */
  Wall: 0,
  /** Ball with a crust that breaks open. */
  Ball: 1,
} as const;
export type MoltenKind = (typeof MoltenKind)[keyof typeof MoltenKind];

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
uniform vec3 sunDirection;
uniform vec3 sunColor;
const int STEPS = 34;
/** Where a place lies in the noise. The pattern boils in its depth, so its shape keeps changing. */
vec3 seedAt(vec3 p, float radius, float kind) {
  if (kind > 0.5) return p / (radius * 2.6) + vec3(0.0, now * 0.05, now * 0.03) + vSeed;
  return vec3(p.xy / 185.0, p.z / 120.0 + now * 0.09) + vSeed;
}
/** Signed distance to the surface, metres. Bumps make it a little too long, see the march. */
float body(vec3 p, float radius, float thick, float left, float kind) {
  vec4 n = textureLod(volumeNoise, seedAt(p, radius, kind), 0.0);
  if (kind > 0.5) {
    return length(p) - radius * (0.82 + 0.3 * (n.r - 0.4));
  }
  float r = length(p.xy);
  float fine = textureLod(volumeNoise, seedAt(p, radius, kind) * 3.3, 0.0).r;
  float ragged = (n.b - 0.5) * 13.0 + (fine - 0.5) * 6.0;
  float rim = radius - thick * 0.9 + ragged * 0.6;
  // The sheet is thin in the middle and swells towards the rim, which is a rolling bulge.
  float half2 = thick * (0.26 + 0.3 * smoothstep(0.3, 1.0, r / radius)) + (n.r - 0.5) * 11.0 + (fine - 0.5) * 4.0;
  float sheet = max(abs(p.z) - half2, r - rim);
  vec2 q = vec2(r - rim, p.z);
  float roll = length(q) - thick * (0.78 + 0.5 * (n.r - 0.45));
  float k = thick * 0.5;
  float m = clamp(0.5 + 0.5 * (roll - sheet) / k, 0.0, 1.0);
  float d = mix(roll, sheet, m) - k * m * (1.0 - m);
  // It tears open from holes when it ends.
  float hole = (n.g * 0.6 + fine * 0.4) - left * 1.25 + 0.1;
  return max(d, hole * 42.0);
}
void main() {
  Ray ray = volumeRay();
  float kind = vExtent.w;
  float radius = vTint.x;
  float thick = vTint.y;
  float heat = vTint.z;
  float left = vTint.w;
  vec3 o = ray.from;
  vec3 w = ray.way;
  // Bounds: a flat drum for the wall, a sphere for the ball.
  float t0;
  float t1;
  if (kind < 0.5) {
    float wide = radius + thick * 0.8;
    float a = max(dot(w.xy, w.xy), 1e-7);
    float b = dot(o.xy, w.xy);
    float h = b * b - a * (dot(o.xy, o.xy) - wide * wide);
    if (h <= 0.0) discard;
    h = sqrt(h);
    float wz = abs(w.z) < 1e-5 ? 1e-5 : w.z;
    vec2 slab = vec2(-thick * 1.5 - o.z, thick * 1.5 - o.z) / wz;
    t0 = max((-b - h) / a, min(slab.x, slab.y));
    t1 = min((-b + h) / a, max(slab.x, slab.y));
  } else {
    float b = dot(o, w);
    float h = b * b - dot(o, o) + radius * radius * 1.3;
    if (h <= 0.0) discard;
    h = sqrt(h);
    t0 = -b - h;
    t1 = -b + h;
  }
  t0 = max(t0, 0.0);
  t1 = min(t1, ray.end);
  if (t1 <= t0) discard;
  float t = t0;
  float nearest = 1e6;
  float at = t0;
  bool isHit = false;
  for (int i = 0; i < STEPS; i++) {
    float d = body(o + w * t, radius, thick, left, kind);
    float relative = d / max(t * pixel, 1e-3);
    if (relative < nearest) {
      nearest = relative;
      at = t;
    }
    if (d < max(t * pixel * 0.7, 0.05)) {
      isHit = true;
      break;
    }
    t += max(d * 0.72, (t1 - t0) * 0.006);
    if (t > t1) break;
  }
  // Coverage of the last pixel at the edge: no steps in the outline.
  float cover = isHit ? 1.0 : smoothstep(1.6, 0.0, nearest);
  if (cover < 0.004) discard;
  vec3 p = o + w * at;
  vec3 q = seedAt(p, radius, kind);
  float e = max(0.02, at * pixel / (kind > 0.5 ? radius * 2.6 : 150.0));
  float lod = clamp(log2(e * 64.0), 0.0, 3.0);
  // Metal pours from the middle to the rim. Two copies of the pattern take turns, each gone
  // before it is stretched too far.
  float r = length(p.xy);
  vec2 out2 = kind < 0.5 && r > 0.01 ? p.xy / r * smoothstep(0.0, 40.0, r) : vec2(0.0);
  vec2 clock = fract(now * 0.55 + vec2(0.0, 0.5));
  vec2 share = 1.0 - abs(clock * 2.0 - 1.0);
  vec3 qa = q - vec3(out2 * (clock.x - 0.5) * 0.42, 0.0);
  vec3 qb = q - vec3(out2 * (clock.y - 0.5) * 0.42, -0.37);
  vec4 wide = textureLod(volumeNoise, qa, lod) * share.x + textureLod(volumeNoise, qb, lod) * share.y;
  vec4 fine = textureLod(volumeNoise, qa * 3.3, lod) * share.x + textureLod(volumeNoise, qb * 3.3, lod) * share.y;
  vec4 grit = textureLod(volumeNoise, qa * 8.7, lod) * share.x + textureLod(volumeNoise, qb * 8.7, lod) * share.y;
  // Slag floats on the metal in plates; between them it is white-hot.
  float plates = smoothstep(0.42, 0.66, wide.r * 0.62 + fine.r * 0.46 - 0.04);
  float seams = smoothstep(0.72, 0.99, fine.a) * 0.75 + smoothstep(0.78, 1.0, wide.a) * 0.55;
  float rim = kind < 0.5 ? smoothstep(radius - thick * 2.4, radius - thick * 0.6, length(p.xy)) : 0.0;
  float glow = 0.58 - 0.34 * plates + 0.4 * seams + 0.36 * rim + (grit.r - 0.5) * 0.26
    + (wide.b - 0.5) * 0.5;
  glow *= mix(0.72, 1.05, heat);
  glow = clamp(glow, 0.14, 1.08);
  // Slope of the surface, from the same noise: light runs over the ridges.
  vec3 slope = vec3(
    textureLod(volumeNoise, qa * 3.3 + vec3(0.03, 0.0, 0.0), lod).r - textureLod(volumeNoise, qa * 3.3, lod).r,
    textureLod(volumeNoise, qa * 3.3 + vec3(0.0, 0.03, 0.0), lod).r - textureLod(volumeNoise, qa * 3.3, lod).r, 0.0);
  vec3 up = kind > 0.5 ? normalize(p) : normalize(vec3(p.xy * rim / radius, sign(-w.z) * (1.1 - rim)));
  vec3 n = normalize(up - slope * 3.6);
  float facing = max(dot(n, -w), 0.0);
  vec3 sun = vec3(dot(sunDirection, vSide), dot(sunDirection, vUp), dot(sunDirection, vAxis));
  float shine = pow(max(dot(reflect(w, n), sun), 0.0), 24.0) * plates;
  vec3 color = heatLight(glow) * 3.4 * (0.5 + 0.5 * facing + 0.3 * (1.0 - plates));
  color += vec3(0.05, 0.03, 0.025) * plates + sunColor * shine * 0.35;
  gl_FragColor = vec4(color * cover, cover) * vClear;
}`;

/** Liquid metal that is marched to its surface: a rolling wall, balls thrown through space. */
export class MoltenBodies {
  private readonly boxes: VolumeBoxes;

  constructor(frame: VfxFrame, noise: BaseTexture) {
    this.boxes = new VolumeBoxes(
      frame,
      'molten',
      CAPACITY,
      fragmentSource,
      Constants.ALPHA_PREMULTIPLIED,
      EFFECT_ORDER.clouds,
      { samplers: ['volumeNoise'] },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
  }

  begin(): void {
    this.boxes.begin();
  }

  /**
   * For this frame only. `heat` 1 is freshly poured. `left` runs from 1 to 0 while a wall falls
   * apart into holes.
   */
  add(
    kind: MoltenKind,
    position: Vector3,
    axis: Vector3,
    radius: number,
    thickness: number,
    heat: number,
    left: number,
    seed: number,
  ): void {
    numbers.r = radius;
    numbers.g = thickness;
    numbers.b = heat;
    const wide = kind === MoltenKind.Wall ? radius + thickness * 0.8 : radius * 1.15;
    const deep = kind === MoltenKind.Wall ? thickness * 1.5 : radius * 1.15;
    this.boxes.add(position, axis, seed, wide, -deep, deep, kind, numbers, left, 0, 0, 0, 0);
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

const numbers = { r: 0, g: 0, b: 0 };
/** Axis of things that look the same from all sides. */
export const ANY_AXIS = new Vector3(0, 1, 0);
