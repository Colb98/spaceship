import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 32;

export const ShaftKind = {
  /** Cone of a lamp in haze, with a clear edge: that is where it sees. */
  Searchlight: 0,
  /** Calm, even ray of a lighthouse. */
  Ray: 1,
  /** Jet of freezing vapour that shoots out along the cone. */
  Breath: 2,
  /** Cone of a radar dish in clear space: a skin of light with arcs that run outwards. */
  Gaze: 3,
} as const;
export type ShaftKind = (typeof ShaftKind)[keyof typeof ShaftKind];

/** The glow reaches this many radii outwards, by kind. */
const HALO: Readonly<Record<ShaftKind, number>> = { 0: 1.06, 1: 3, 2: 1.3, 3: 1 };

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
const int STEPS = 14;
/** Light of the skin of a gaze at a point on it, \`t\` metres from the eye. */
float gazeSkin(vec3 p, vec3 w, float k, float radius, float len, float t, float x) {
  float along = p.z / len;
  vec3 n = normalize(vec3(p.xy / max(length(p.xy), 0.01), -k));
  // Seen along the skin there is more of it: that draws the outline of the cone.
  float grazing = 1.0 / (abs(dot(n, w)) + 0.09);
  float dust = textureLod(volumeNoise, p / 150.0 + vSeed + vec3(0.0, 0.0, -now * 0.05), 0.0).g;
  float angle = atan(p.y, p.x);
  // Arcs run out from the dish; with suspicion they follow each other faster.
  float run = p.z / 130.0 - now * (0.9 + 1.7 * x);
  float px = t * pixel / 130.0;
  float arc = smoothstep(0.045 + px * 1.5, px * 0.5, abs(fract(run) - 0.5)) * smoothstep(0.4, 0.08, px);
  float broken = step(0.32, fract(angle * 1.9099 + floor(run) * 0.37));
  float ribs = smoothstep(0.03 + t * pixel / radius, 0.0, abs(fract(angle * 1.2732 + 0.5) - 0.5));
  float fade = smoothstep(0.0, 0.02, along) * (1.0 - smoothstep(0.82, 1.0, along));
  return (grazing * (0.045 + 0.12 * dust) + arc * broken * (0.24 + 0.4 * x) + ribs * 0.1) * fade * (1.0 - 0.45 * along);
}
void main() {
  Ray ray = volumeRay();
  float len = vExtent.w;
  float r0 = vTint.w;
  float r1 = vState.x;
  float power = vState.y;
  float kind = vState.z;
  float x = vState.w;
  float reach = kind < 0.5 ? ${HALO[0].toFixed(2)} : kind < 1.5 ? ${HALO[1].toFixed(2)} : kind < 2.5 ? ${HALO[2].toFixed(2)} : ${HALO[3].toFixed(2)};
  float k = (r1 - r0) / len;
  float slope = k * reach;
  float base = r0 * reach;
  vec3 o = ray.from;
  vec3 w = ray.way;
  // Part of the ray inside of the (blunt) cone.
  float wide = base + slope * o.z;
  float a = dot(w.xy, w.xy) - slope * slope * w.z * w.z;
  float b = dot(o.xy, w.xy) - slope * w.z * wide;
  float c = dot(o.xy, o.xy) - wide * wide;
  float h = b * b - a * c;
  float t0 = 0.0;
  float t1 = min(ray.end, 1e5);
  if (abs(a) < 1e-7) a = 1e-7;
  if (a > 0.0) {
    if (h <= 0.0) discard;
    h = sqrt(h);
    t0 = max(t0, (-b - h) / a);
    t1 = min(t1, (-b + h) / a);
  } else if (h > 0.0) {
    h = sqrt(h);
    float near = (-b + h) / a;
    float far = (-b - h) / a;
    if (w.z > 0.0) t0 = max(t0, far);
    else t1 = min(t1, near);
  }
  float wz = abs(w.z) < 1e-5 ? 1e-5 : w.z;
  vec2 slab = vec2(-o.z / wz, (len - o.z) / wz);
  t0 = max(t0, min(slab.x, slab.y));
  t1 = min(t1, max(slab.x, slab.y));
  if (t1 <= t0) discard;
  if (kind > 2.5) {
    // Worked out at the two walls instead of step by step: these cones fill half the sky.
    float skin = 0.0;
    vec3 near = o + w * t0;
    vec3 far = o + w * t1;
    bool isInside = t0 <= 0.0;
    if (!isInside && near.z > 0.5 && near.z < len - 0.5) skin += gazeSkin(near, w, k, r0 + k * near.z, len, t0, x);
    float open = min(ray.end, 1e5);
    if (t1 < open * 0.999 && far.z > 0.5 && far.z < len - 0.5) skin += gazeSkin(far, w, k, r0 + k * far.z, len, t1, x) * 0.8;
    // A breath of light in between, and a spot on whatever solid thing stands in it.
    vec3 middle = o + w * mix(t0, t1, 0.5);
    float haze = textureLod(volumeNoise, middle / 210.0 + vSeed + now * 0.015, 0.0).r;
    float depth = (t1 - t0) / (r0 + k * clamp(middle.z, 0.0, len) + 8.0);
    float body = min(depth, 6.0) * (0.012 + 0.03 * haze * haze) * (1.0 - 0.7 * clamp(middle.z / len, 0.0, 1.0));
    float spot = 0.0;
    if (ray.end < 1e8 && t1 >= open * 0.999 && open > t0) {
      vec3 hit = o + w * open;
      float edge = length(hit.xy) / (r0 + k * hit.z);
      spot = (0.16 + 0.5 * smoothstep(0.86, 0.97, edge) * smoothstep(1.0, 0.985, edge)) * (1.0 - 0.6 * hit.z / len);
    }
    float shine = (skin + body * (1.0 + x) + spot) * power * smoothstep(0.0, 40.0, t1);
    vec3 pale = mix(vTint.rgb, vec3(1.0), clamp(shine * 0.25, 0.0, 0.45));
    gl_FragColor = vec4(pale * shine * mix(0.35, 1.0, vClear), 0.0);
    return;
  }
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * dither;
  float sum = 0.0;
  float body = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + w * t;
    float radius = max(r0 + k * p.z, 0.01);
    float d = length(p.xy) / radius;
    float along = clamp(p.z / len, 0.0, 1.0);
    if (kind < 0.5) {
      vec4 haze = textureLod(volumeNoise, p / 96.0 + vSeed + vec3(now * 0.02, 0.0, now * 0.03), 0.0);
      float dust = haze.r;
      float fine = haze.g;
      float beam = smoothstep(1.03, 0.8, d) * (0.72 + 0.5 * exp(-d * d * 5.0));
      float fade = pow(1.0 - along, 0.8) / (1.0 + 9.0 * along);
      sum += beam * fade * (0.12 + 1.1 * dust * dust * dust + 0.7 * fine * fine * fine) * 9.0 / (radius + 6.0);
    } else if (kind < 1.5) {
      vec4 haze = textureLod(volumeNoise, vec3(p.xy / 38.0, p.z / 70.0 - now * 0.06) + vSeed, 0.0);
      float dust = haze.g;
      float fine = haze.r;
      float shine = exp(-d * d * 2.8) * 1.5 + exp(-d * d * 14.0) * 1.8 * (1.0 + x)
        + 0.16 * pow(max(1.0 - d / ${HALO[1].toFixed(2)}, 0.0), 2.0);
      float fade = smoothstep(0.0, r0 * 0.6, p.z) * (1.0 - smoothstep(0.55, 1.0, p.z / 6500.0));
      sum += shine * fade * (0.55 + 0.7 * dust * dust + 0.5 * fine * fine) / radius;
    } else {
      // The front runs down the cone; behind it the vapour hangs, swells and thins out.
      float front = smoothstep(0.0, 1.0, x * 3.2) * 1.1;
      vec3 q = vec3(p.xy / (radius * 1.15), p.z / 95.0 - x * 6.0);
      float puff = textureLod(volumeNoise, q * vec3(0.45, 0.45, 0.8) + vSeed, 0.0).r;
      float fray = textureLod(volumeNoise, q * vec3(1.4, 1.4, 2.4) + vSeed * 2.0, 0.0).g;
      float edge = 1.0 - d + (puff - 0.55) * 1.1;
      float gas = smoothstep(0.0, 0.5, edge) - fray * 0.55 * (1.0 - smoothstep(0.0, 0.8, edge));
      gas = max(gas, 0.0) * smoothstep(front, front - 0.16, along);
      float jet = exp(-d * d * 7.0) * (1.0 - smoothstep(0.1, 0.55, x)) * (1.0 - along);
      body += gas * (1.0 - smoothstep(0.35, 1.0, x)) * 3.4 / (radius + 26.0);
      sum += jet * 2.6 / radius;
    }
    t += dt;
  }
  float light = sum * dt * power;
  if (kind > 1.5) {
    float thick = 1.0 - exp(-body * dt * power);
    vec3 white = mix(vTint.rgb, vec3(1.0), 0.35);
    // Leaves room to see: vapour that fills the picture stays thin.
    thick *= mix(0.45, 1.0, smoothstep(0.0, 90.0, t0));
    gl_FragColor = vec4(white * thick * 0.95 + vTint.rgb * light, thick) * vClear;
    return;
  }
  // Looking into the lamp the light of the whole length adds up: keep that readable.
  light = kind < 0.5 ? 1.1 * light / (1.1 + light) : 5.0 * light / (5.0 + light);
  // The ship may fly in the ray: around the eye it thins out.
  if (kind > 0.5) light *= mix(0.3, 1.0, smoothstep(0.0, 60.0, t0));
  vec3 color = mix(vTint.rgb, vec3(dot(vTint.rgb, vec3(0.34))), clamp(light * 0.12, 0.0, 0.5));
  gl_FragColor = vec4(color * light * mix(0.35, 1.0, vClear), 0.0);
}`;

/** Light and vapour in the shape of a cone or a ray, with dust in it that drifts. */
export class LightShafts {
  private readonly boxes: VolumeBoxes;

  constructor(frame: VfxFrame, noise: BaseTexture) {
    this.boxes = new VolumeBoxes(
      frame,
      'shafts',
      CAPACITY,
      fragmentSource,
      // An alpha of 0 only adds light, vapour covers what is behind it: one mode for both.
      Constants.ALPHA_PREMULTIPLIED,
      EFFECT_ORDER.shafts,
      { samplers: ['volumeNoise'] },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
  }

  begin(): void {
    this.boxes.begin();
  }

  /** For this frame only. The radius grows from `startRadius` to `endRadius`. */
  add(
    kind: ShaftKind,
    origin: Vector3,
    direction: Vector3,
    length: number,
    startRadius: number,
    endRadius: number,
    color: Color3,
    power: number,
    x = 0,
    seed = 0.4,
  ): void {
    if (power <= 0.001 || length <= 0.5) return;
    const widest = Math.max(startRadius, endRadius) * HALO[kind];
    this.boxes.add(
      origin,
      direction,
      seed,
      widest,
      0,
      length,
      length,
      color,
      startRadius,
      endRadius,
      power,
      kind,
      x,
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
