import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import type { Distortion } from './Distortion';
import { MATH_GLSL } from './glsl';
import { RibbonWriter } from './Ribbons';
import type { Ribbons } from './Ribbons';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 96;
/** Widest part of the flame in nozzle radii. */
const WIDEST = 1.9;

const plumeSource = `
${VOLUME_GLSL}
${MATH_GLSL}
const int STEPS = 26;
void main() {
  Ray ray = volumeRay();
  float radius = vTint.w;
  float len = vExtent.w;
  float throttle = vState.x;
  float boost = vState.y;
  // Everything below is in nozzle radii.
  vec3 o = ray.from / radius;
  vec3 w = ray.way;
  float end = ray.end / radius;
  float L = len / radius;
  float a = dot(w.xy, w.xy);
  float b = dot(o.xy, w.xy);
  float c = dot(o.xy, o.xy) - ${(WIDEST * WIDEST).toFixed(3)};
  float h = b * b - a * c;
  float wz = abs(w.z) < 1e-5 ? 1e-5 : w.z;
  vec2 slab = vec2(-o.z / wz, (L - o.z) / wz);
  float t0 = min(slab.x, slab.y);
  float t1 = max(slab.x, slab.y);
  if (a > 1e-8) {
    if (h <= 0.0) discard;
    h = sqrt(h);
    t0 = max(t0, (-b - h) / a);
    t1 = min(t1, (-b + h) / a);
  } else if (c > 0.0) discard;
  t0 = max(t0, 0.0);
  t1 = min(t1, end);
  if (t1 <= t0) discard;
  float dt = (t1 - t0) / float(STEPS);
  // Interleaved gradient noise: its grain is even enough for the bloom to hide it.
  float t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float cell = mix(1.5, 2.3, boost);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + w * t;
    float z = p.z;
    float r = length(p.xy);
    float s = clamp(z / L, 0.0, 1.0);
    float rush = noise3(vec3(p.xy * 1.6, z * 0.55 - now * 34.0) + vSeed);
    float lick = noise3(vec3(p.xy * 3.4, z * 1.2 - now * 58.0) + vSeed * 3.0);
    float flutter = 0.78 + 0.32 * rush + 0.24 * lick;
    float profile = (0.86 + 0.42 * smoothstep(0.0, 0.1, s)) * pow(1.0 - s, 0.62) * flutter;
    float q = r / max(profile, 0.02);
    float sheath = exp(-q * q * 2.4) * (1.0 - s);
    // Shock diamonds: the jet narrows and flares, brightest where the cones meet.
    float f = fract(z / cell);
    float cone = abs(f - 0.5) * 2.0;
    float diamond = smoothstep(0.85 * cone + 0.12, 0.0, r) * smoothstep(0.05, 0.9, cone)
      * exp(-z / (cell * mix(1.1, 1.6, boost)));
    float node = exp(-pow((f - 0.02) * 5.0, 2.0)) + exp(-pow((f - 1.02) * 5.0, 2.0));
    float core = exp(-r * r * 9.0) * pow(1.0 - s, 2.0);
    vec3 hot = mix(vTint.rgb, vec3(1.0), 0.55);
    sum += vTint.rgb * sheath * (0.1 + 0.95 * rush * rush * (0.4 + lick))
      + hot * (diamond * (0.8 + 1.2 * node) * 1.5 + core * 0.75) * (0.7 + 0.5 * lick);
    t += dt;
  }
  float power = mix(0.16, 1.0, throttle) * mix(1.0, 1.55, boost);
  // Along the jet the line of sight is long: keep that from burning out the picture.
  vec3 light = sum * dt * power * 2.0;
  light = light / (1.0 + max(light.r, max(light.g, light.b)) * 0.1);
  gl_FragColor = vec4(light * vClear, 1.0);
}`;

export interface EngineTrailOptions {
  /** Radius of the nozzle in metres; by default the scale of the node. */
  radius?: number;
  /** Linear colour of the flame. */
  color?: Color3;
  /** Direction of the exhaust in the space of the node. */
  axis?: Vector3;
  /** False leaves out the band behind the ship, for swarms of small enemies. */
  hasRibbon?: boolean;
}

/** One engine: a flame with shock diamonds and a fading band. Set `throttle` and `boost`. */
export class EngineTrail {
  /** 0 to 1. */
  throttle = 0;
  /** 0 to 1, blend it in over a few frames. */
  boost = 0;
  /** 0 = healthy, 1 = about to fail: the flame stutters. */
  damage = 0;
  isVisible = true;
  readonly color: Color3;
  /** @internal */
  readonly seed: number;
  /** @internal */
  readonly writer: RibbonWriter | null;
  /** @internal */
  readonly axis: Vector3;
  /** @internal */
  readonly radius: number;
  /** @internal */
  smoothThrottle = 0;

  /** @internal Use `VfxDirector.createEngineTrail`. */
  constructor(
    readonly node: TransformNode,
    options: EngineTrailOptions,
    ribbons: Ribbons,
    seed: number,
    private readonly remove: (trail: EngineTrail) => void,
  ) {
    this.color = (options.color ?? new Color3(0.16, 0.5, 1)).clone();
    this.axis = (options.axis ?? new Vector3(0, 0, 1)).clone();
    this.radius = options.radius ?? 0;
    this.seed = seed;
    this.writer = (options.hasRibbon ?? true) ? new RibbonWriter(ribbons) : null;
  }

  dispose(): void {
    this.remove(this);
  }
}

/** Draws the flames of all engines in one call. */
export class EngineTrails {
  private readonly boxes: VolumeBoxes;
  private readonly trails: EngineTrail[] = [];
  private seed = 0;

  constructor(
    private readonly frame: VfxFrame,
    private readonly ribbons: Ribbons,
    private readonly distortion: Distortion | null,
  ) {
    this.boxes = new VolumeBoxes(
      frame,
      'plumes',
      CAPACITY,
      plumeSource,
      Constants.ALPHA_ONEONE,
      EFFECT_ORDER.plumes,
    );
  }

  create(node: TransformNode, options: EngineTrailOptions = {}): EngineTrail {
    this.seed = (this.seed + 3.7) % 50;
    const trail = new EngineTrail(node, options, this.ribbons, this.seed, (gone) => {
      const index = this.trails.indexOf(gone);
      if (index >= 0) this.trails.splice(index, 1);
    });
    this.trails.push(trail);
    return trail;
  }

  /** `dt` is simulation time. */
  update(dt: number): void {
    const { now } = this.frame;
    this.boxes.begin();
    for (const trail of this.trails) {
      const { node } = trail;
      if (!trail.isVisible || !node.isEnabled()) {
        trail.writer?.update(now, origin, 0, 0, 0, trail.color, 0);
        continue;
      }
      const world = node.getWorldMatrix();
      world.getTranslationToRef(origin);
      Vector3.TransformNormalToRef(trail.axis, world, axis);
      const scale = axis.length();
      axis.scaleInPlace(1 / Math.max(scale, 1e-6));
      const radius = trail.radius > 0 ? trail.radius : scale;

      trail.smoothThrottle += (trail.throttle - trail.smoothThrottle) * (1 - Math.exp(-dt / 0.09));
      const stutter =
        trail.damage > 0
          ? 1 - trail.damage * Math.max(0, Math.sin(now * 31 + trail.seed) * Math.sin(now * 47))
          : 1;
      const throttle = trail.smoothThrottle * stutter;
      const boost = trail.boost * stutter;
      const length = radius * (2.2 + 7.5 * throttle + 11 * boost);
      this.boxes.add(
        origin,
        axis,
        trail.seed,
        radius * WIDEST,
        0,
        length,
        length,
        trail.color,
        radius,
        throttle,
        boost,
        0,
        0,
      );
      // Starts well behind the nozzle: hot gas must not seem to bend the hull.
      axis.scaleToRef(length * 0.45, scratch).addInPlace(origin);
      this.distortion?.addHaze(
        scratch,
        axis,
        length * 1.3,
        radius * 2,
        0.07 * throttle + 0.09 * boost,
      );
      if (!trail.writer) continue;
      // The band starts where the flame ends, or it would shine through the flame.
      axis.scaleToRef(length * 0.35, scratch).addInPlace(origin);
      trail.writer.update(
        now,
        scratch,
        radius * 0.55,
        2.2,
        0.55 + 0.75 * boost,
        trail.color,
        (0.32 * throttle + 0.8 * boost) * stutter,
      );
    }
    this.boxes.end();
  }

  /** See `InstancedQuads.warmUp`. Ended by the next `update`. */
  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.trails.length = 0;
    this.boxes.dispose();
  }
}

const origin = new Vector3();
const axis = new Vector3();
const scratch = new Vector3();
