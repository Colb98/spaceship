import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { MATH_GLSL, VEIL_COUNT } from './glsl';
import type { QualityLevel } from './RenderPipeline';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 24;
/** Wisps reach this far beyond the radius that counts for the rules. */
const REACH = 1.2;

export const CloudKind = {
  /** Pale and even: a place to hide in. */
  Fog: 0,
  /** Dark heaps with lightning inside. */
  Storm: 1,
} as const;
export type CloudKind = (typeof CloudKind)[keyof typeof CloudKind];

const STEPS: Readonly<Record<QualityLevel, number>> = { low: 10, medium: 14, high: 19 };

const fragmentSource = (steps: number, hasSky: boolean): string => `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
const int STEPS = ${String(steps)};
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;
${hasSky ? 'uniform samplerCube skyLight;' : ''}
/** How deep a place lies in the gas: below 0 outside, 1 and more well inside. One texture read. */
float heapAt(vec3 p, float metres, vec3 shift, float storm, float lod) {
  // The pattern keeps its size in metres, or large banks would look like small ones close by.
  vec4 wide = textureLod(volumeNoise, p * metres / mix(360.0, 300.0, storm) + shift, lod);
  // Held down in the middle, so that there are caves and curtains inside as well.
  return min((1.0 - length(p)) * mix(2.6, 2.5, storm), mix(0.95, 0.62, storm))
    + (wide.r - 0.56) * mix(1.5, 3.1, storm) + (wide.b - 0.5) * mix(0.7, 0.9, storm);
}
/** Density from 0 to 1. Fine cells gnaw at the thin parts first: that makes heads and wisps. */
float gasAt(float heap, vec3 p, float metres, vec3 shift, float storm, float lod) {
  float drift = now * 0.0045;
  vec4 fine = textureLod(volumeNoise,
    p * metres / mix(116.0, 88.0, storm) + shift.yzx + vec3(drift, -drift, drift * 0.6), lod);
  float d = smoothstep(0.0, mix(1.1, 0.5, storm), heap);
  d -= (1.0 - d * 0.8) * fine.g * mix(0.7, 0.85, storm);
  d *= 0.6 + 0.75 * fine.r;
  return clamp(d, 0.0, 1.0) * smoothstep(${REACH.toFixed(2)}, 1.0, length(p));
}
void main() {
  Ray ray = volumeRay();
  float radius = vTint.w;
  float storm = vExtent.w;
  float charge = vState.x;
  float power = vState.y;
  float present = vState.w;
  float outer = radius * ${REACH.toFixed(2)};
  float b = dot(ray.from, ray.way);
  float h = b * b - dot(ray.from, ray.from) + outer * outer;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 8.0);
  float t1 = min(-b + h, ray.end);
  if (t1 <= t0) discard;
  vec3 sun = vec3(dot(sunDirection, vSide), dot(sunDirection, vUp), dot(sunDirection, vAxis));
  vec3 shift = hash3(vSeed) * 7.0;
  // Metres until half of the light is gone, in the thick of it.
  float sigma = mix(0.026, 0.046, storm) * present;
  float span = t1 - t0;
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float lod = clamp(log2(max(t0, 1.0) * pixel * 180.0 / 360.0), 0.0, 2.5);

  // Discharges in the cloud: where they are and how bright they are now.
  vec4 flashes[3];
  for (int k = 0; k < 3; k++) {
    float rate = 1.6 + float(k) * 0.7 + 3.2 * charge;
    float clock = now * rate + vSeed * (3.1 + float(k) * 5.7);
    float beat = floor(clock);
    float x = clock - beat;
    vec3 dice = hash3(beat * 1.31 + float(k) * 19.0 + vSeed);
    float strength = step(1.0 - charge * 0.95 - 0.06, hash1(beat * 2.7 + float(k) + vSeed * 9.0));
    float flicker = exp(-x * 7.0) + 0.7 * exp(-abs(x - 0.22) * 22.0) + 0.4 * exp(-abs(x - 0.36) * 26.0);
    flashes[k] = vec4((dice - 0.5) * 1.15, strength * flicker * storm * (0.35 + 1.5 * charge));
  }

  vec3 enter = normalize(ray.from + ray.way * t0 + vec3(1e-4));
  vec3 outwards = vSide * enter.x + vUp * enter.y + vAxis * enter.z;
  vec3 way = vSide * ray.way.x + vUp * ray.way.y + vAxis * ray.way.z;
${
  hasSky
    ? `  vec3 sky = min(textureLod(skyLight, outwards, 5.0).rgb, vec3(1.2));
  vec3 beyond = min(textureLod(skyLight, way, 4.5).rgb, vec3(1.2));
  vec3 fill = sky * 0.5 + beyond * 0.7 + ambientColor * 0.16;`
    : '  vec3 fill = ambientColor;'
}
  float facing = dot(way, sunDirection);
  // Gas scatters most light onwards: edges in front of the sun shine.
  float phase = 0.62 + 1.9 * pow(max(facing, 0.0), 6.0) + 0.25 * max(-facing, 0.0);
  vec3 bolt = vec3(0.42, 0.62, 1.0);

  vec3 sum = vec3(0.0);
  float through = 1.0;
  // Long steps through thin air, short ones where the gas is thick enough to see their edges.
  float longStep = span / float(STEPS) * 2.0;
  float shortStep = min(mix(11.0, 5.0, storm) * 30.0 / float(STEPS), longStep);
  float stride = min(longStep, shortStep * 2.0);
  float t = t0 + stride * dither;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = (ray.from + ray.way * t) / radius;
    float heap = heapAt(p, radius, shift, storm, lod);
    float dt = stride;
    // The next step is chosen by what lies here; it never outgrows the way that is left.
    float rest = (t1 - t) / float(STEPS - i);
    stride = mix(longStep, max(shortStep, rest * 0.8), smoothstep(-0.9, 0.15, heap));
    // Room to see the ship and what comes at it: the first metres are thin and need less care.
    float close = mix(0.1, 1.0, smoothstep(14.0, mix(110.0, 95.0, storm), t));
    stride *= 1.0 + 1.2 * (1.0 - close);
    if (heap > 0.0) {
      float d = gasAt(heap, p, radius, shift, storm, lod);
      // How much gas lies between this place and the sun: read close by, guessed further out.
      float shade = clamp(heapAt(p + sun * 0.13, radius, shift, storm, lod + 1.0), 0.0, 1.6);
      vec3 beyondIt = p + sun * 0.4;
      float dark = shade * 1.25 + clamp((1.0 - length(beyondIt)) * 2.0, 0.0, 0.9);
      float lit = (exp(-dark * mix(0.8, 2.3, storm)) + 0.2 * exp(-dark * 0.5)) * (1.0 - 0.5 * exp(-d * 4.0));
      // Hollows between the heads get no light from the sky.
      float open = exp(-clamp(heap, 0.0, 1.5) * mix(0.55, 1.5, storm));
      vec3 light = sunColor * lit * phase * mix(0.85, 0.8, storm) + fill * mix(open, 1.0, 0.15) * mix(1.25, 1.0, storm);
      vec3 glow = vec3(0.0);
      if (storm > 0.5) {
        float heart = exp(-dot(p, p) * 2.4) * (charge * charge * 0.6 + power * 1.5);
        float near = 0.0;
        for (int k = 0; k < 3; k++) {
          vec3 q = p - flashes[k].xyz;
          near += flashes[k].w * exp(-dot(q, q) * 6.5);
        }
        if (heart + near > 0.012) {
          float vein = textureLod(volumeNoise, p * radius / 260.0 + shift.zxy, lod).a;
          vein = smoothstep(0.86, 0.99, vein);
          // The charge glows from the heart outwards, and brighter while a bolt gathers.
          glow = bolt * heart * (0.55 + 0.9 * vein)
            + mix(bolt, vec3(1.0, 0.95, 1.0), 0.35) * near * (1.5 + 12.0 * vein * vein);
        }
      }
      float cut = exp(-d * sigma * close * dt);
      sum += through * (1.0 - cut) * (light * vTint.rgb + glow);
      through *= cut;
      if (through < 0.03) break;
    }
    t += stride;
    if (t > t1) break;
  }
  // The last few percent would let a bright planet shine through solid cloud.
  float alpha = min((1.0 - through) * 1.035, 1.0);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(sum, alpha);
}`;

/** One bank of fog or one thunderhead, for the frame being drawn. */
export class CloudSpec {
  readonly position = new Vector3();
  /** Radius that counts for the rules, metres. Wisps reach a little further. */
  radius = 200;
  kind: CloudKind = CloudKind.Fog;
  seed = 1;
  /** Storms: 0 to 1, how much lightning flickers inside. */
  charge = 0;
  /** Storms: 0 to 1 while a bolt gathers. */
  power = 0;
  /** 0 to 1: clouds appear and leave softly. */
  presence = 1;
  readonly tint = new Color3(0.8, 0.9, 1);
}

/**
 * Clouds with a real inside. Every pixel marches along its line of sight, gathers the light of
 * the sun, of the sky and of the lightning, and stops at whatever solid thing stands there.
 */
export class CloudVolumes {
  private readonly boxes: VolumeBoxes;
  private readonly pool = Array.from({ length: CAPACITY }, () => new CloudSpec());
  private readonly order: { spec: CloudSpec; far: number }[];
  private count = 0;

  constructor(
    private readonly frame: VfxFrame,
    noise: BaseTexture,
    skyLight: BaseTexture | null,
    quality: QualityLevel,
  ) {
    this.boxes = new VolumeBoxes(
      frame,
      'clouds',
      CAPACITY,
      fragmentSource(STEPS[quality], skyLight !== null),
      Constants.ALPHA_PREMULTIPLIED,
      EFFECT_ORDER.clouds,
      { samplers: ['volumeNoise', ...(skyLight ? ['skyLight'] : [])], isBall: true },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
    if (skyLight) this.boxes.material.setTexture('skyLight', skyLight);
    this.order = this.pool.map((spec) => ({ spec, far: 0 }));
  }

  begin(): void {
    this.count = 0;
  }

  /** The next free cloud of this frame. Set every field. Null when there are too many. */
  next(): CloudSpec | null {
    return this.pool[this.count++] ?? null;
  }

  /** Sorts the clouds, draws them, and tells the other effects what they hide. */
  end(): void {
    const { frame, order } = this;
    const count = Math.min(this.count, CAPACITY);
    for (let i = 0; i < order.length; i++) {
      const entry = order[i];
      const spec = this.pool[i];
      if (!entry || !spec) continue;
      entry.spec = spec;
      entry.far = i < count ? Vector3.Distance(spec.position, frame.eye) - spec.radius : 1e9;
    }
    order.sort(byDistance);
    this.boxes.begin();
    // The far ones first, so that the near ones cover them.
    for (let i = count - 1; i >= 0; i--) {
      const spec = order[i]?.spec;
      if (!spec || spec.presence <= 0.002) continue;
      const reach = spec.radius * REACH;
      this.boxes.add(
        spec.position,
        UP,
        spec.seed,
        reach,
        -reach,
        reach,
        spec.kind,
        spec.tint,
        spec.radius,
        spec.charge,
        spec.power,
        0,
        spec.presence,
      );
    }
    this.boxes.end();
    const { veils } = frame;
    let density = 0;
    for (let i = 0; i < VEIL_COUNT; i++) {
      const spec = i < count ? order[i]?.spec : undefined;
      veils[i * 4] = spec?.position.x ?? 0;
      veils[i * 4 + 1] = spec?.position.y ?? 0;
      veils[i * 4 + 2] = spec?.position.z ?? 0;
      veils[i * 4 + 3] = spec && spec.presence > 0.1 ? spec.radius * 0.92 : 0;
      if (spec)
        density = Math.max(density, (spec.kind === CloudKind.Storm ? 0.02 : 0.009) * spec.presence);
    }
    frame.veilDensity = density;
  }

  /** True while a cloud is on screen or close by. */
  get isActive(): boolean {
    return this.count > 0;
  }

  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }
}

const byDistance = (a: { far: number }, b: { far: number }): number => a.far - b.far;
const UP = new Vector3(0, 1, 0);
