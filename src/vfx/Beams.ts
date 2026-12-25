import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { MATH_GLSL } from './glsl';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 16;
/** The halo reaches this many beam radii outwards. */
const HALO = 3.4;
const RISE_SECONDS = 0.05;
const FALL_SECONDS = 0.28;

const fragmentSource = `
${VOLUME_GLSL}
${MATH_GLSL}
void main() {
  Ray ray = volumeRay();
  float radius = vTint.w;
  float len = vExtent.w;
  float power = vState.x;
  float thin = vState.y;
  // Part of the ray that lies between the two ends of the beam.
  float slope = abs(ray.way.z) < 1e-4 ? 1e-4 : ray.way.z;
  float a = -ray.from.z / slope;
  float b = (len - ray.from.z) / slope;
  float first = max(min(a, b), 0.0);
  float last = max(a, b);
  if (last <= first) discard;
  float flat2 = max(dot(ray.way.xy, ray.way.xy), 1e-6);
  float t = clamp(-dot(ray.from.xy, ray.way.xy) / flat2, first, last);
  vec3 p = ray.from + ray.way * t;
  float d = length(p.xy) / radius;
  float seen = smoothstep(-radius * 1.2, radius * 0.4, ray.end - t);
  // Energy runs along the beam and frays its edge.
  float flow = p.z / radius;
  float speed = now * 60.0;
  float angle = atan(p.y, p.x);
  float fray = noise2(vec2(flow * 0.32 - speed * 0.5, angle * 0.8 + vSeed)) * 0.6
    + noise2(vec2(flow * 1.1 - speed, angle * 1.7 + vSeed * 3.0)) * 0.4;
  float swell = noise2(vec2(flow * 0.07 - speed * 0.22, vSeed));
  float wide = thin * (0.72 + 0.4 * swell);
  float rim = d / max(wide, 0.02);
  float core = exp(-pow(rim * 2.1, 4.0));
  float body = exp(-rim * rim * (1.5 + 1.8 * fray));
  float halo = pow(max(1.0 - d / ${HALO.toFixed(1)}, 0.0), 2.6);
  // Looking along the beam, the light of its whole length adds up.
  float deep = min(1.0 / sqrt(flat2), 1.7);
  float ends = smoothstep(0.0, radius * 1.5, p.z) * 0.85 + 0.15;
  vec3 color = vTint.rgb * (body * (1.0 + 2.2 * fray) + halo * 0.28)
    + (vTint.rgb * 0.5 + vec3(0.6)) * core * (1.6 + 1.6 * swell);
  // Where a beam fills the view, inside of it or right beside it, the picture stays readable.
  float close = radius * 2.1 / max(t, 0.1);
  float near = max(1.0 / (1.0 + close * close), 0.07);
  gl_FragColor = vec4(color * power * deep * seen * ends * near, 1.0);
}`;

/** One heavy laser. Move `origin`, `direction` and `length` while it sweeps. */
export class Beam {
  readonly origin = new Vector3();
  readonly direction = new Vector3(0, 0, 1);
  readonly color = new Color3(1, 0.5, 1);
  length = 100;
  /** Radius of the volume that hurts, in metres. */
  radius = 4;
  /** @internal */
  birth = 0;
  /** @internal Simulation time at which the beam starts to fade. */
  until = 0;
  /** @internal */
  isActive = false;
  /** @internal */
  seed = 0;

  /** Lets the beam fade out now. */
  stop(now: number): void {
    this.until = Math.min(this.until, now);
  }
}

/** Heavy laser beams: a blinding core, a frayed body and a halo in the colour of the weapon. */
export class Beams {
  private readonly boxes: VolumeBoxes;
  private readonly pool = Array.from({ length: CAPACITY }, () => new Beam());
  private cursor = 0;

  constructor(private readonly frame: VfxFrame) {
    this.boxes = new VolumeBoxes(
      frame,
      'beams',
      CAPACITY,
      fragmentSource,
      Constants.ALPHA_ONEONE,
      EFFECT_ORDER.beams,
    );
  }

  /** Beams on screen now, for haze and lights along them. */
  get active(): readonly Beam[] {
    return this.pool;
  }

  /** Fires a beam that stays for `seconds`, or until `stop` when that is infinite. */
  fire(
    birth: number,
    origin: Vector3,
    direction: Vector3,
    length: number,
    radius: number,
    color: Color3,
    seconds: number,
  ): Beam {
    const beam = this.pool.find((entry) => !entry.isActive) ?? this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % CAPACITY;
    if (!beam) throw new Error('The beam pool is empty');
    beam.origin.copyFrom(origin);
    beam.direction.copyFrom(direction).normalize();
    beam.length = length;
    beam.radius = radius;
    beam.color.copyFrom(color);
    beam.birth = birth;
    beam.until = birth + seconds;
    beam.seed = (beam.seed + 7.31) % 97;
    beam.isActive = true;
    return beam;
  }

  clear(): void {
    for (const beam of this.pool) beam.isActive = false;
  }

  update(): void {
    const { now } = this.frame;
    this.boxes.begin();
    for (const beam of this.pool) {
      if (!beam.isActive) continue;
      const fall = (now - beam.until) / FALL_SECONDS;
      if (fall >= 1) {
        beam.isActive = false;
        continue;
      }
      const rise = Math.min(1, Math.max(0, now - beam.birth) / RISE_SECONDS);
      const left = fall > 0 ? 1 - fall : 1;
      this.boxes.add(
        beam.origin,
        beam.direction,
        beam.seed,
        beam.radius * HALO,
        0,
        beam.length,
        beam.length,
        beam.color,
        beam.radius,
        rise * left,
        // Dying beams collapse to a thread before they vanish.
        (0.3 + 0.7 * rise) * (0.12 + 0.88 * left * left),
        0,
        0,
      );
    }
    this.boxes.end();
  }

  /** See `InstancedQuads.warmUp`. Ended by the next `update`. */
  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }
}
