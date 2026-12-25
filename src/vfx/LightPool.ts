import { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { LIGHT_COUNT } from './glsl';
import type { VfxFrame } from './VfxFrame';

const REQUESTS = 48;
/** Irradiance below which a light is not worth its place. Sunlight is about 4. */
const FAINTEST = 0.04;
/** Seconds. Lights with a shorter life than this are meant to be renewed all the time. */
const STEADY = 0.1;

class LightRequest {
  birth = -1;
  life = 0;
  readonly position = new Vector3();
  readonly drift = new Vector3();
  r = 0;
  g = 0;
  b = 0;
  intensity = 0;
  flicker = 0;
  /** Current intensity over its distance to the camera, to compare requests. */
  weight = 0;
}

/**
 * A few real lights for many flashes: the brightest ones near the camera get them. The lights
 * always stay switched on, because changing their number makes every material recompile.
 */
export class LightPool {
  private readonly lights: PointLight[] = [];
  private readonly requests = Array.from({ length: REQUESTS }, () => new LightRequest());
  private readonly ranking = [...this.requests];

  constructor(private readonly frame: VfxFrame) {
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const light = new PointLight(`vfxLight${String(i)}`, new Vector3(0, -1e6, 0), frame.scene);
      light.intensity = 0;
      light.range = 1;
      this.lights.push(light);
    }
  }

  /**
   * A flash that fades over `life` seconds. `intensity` is the irradiance at one metre: to light
   * a hull at distance d as strongly as the sun, it takes about 4 d².
   */
  flash(
    birth: number,
    position: Vector3,
    drift: Vector3,
    color: Color3,
    intensity: number,
    life: number,
    flicker = 0,
  ): void {
    let chosen = this.requests[0];
    for (const request of this.requests) {
      if (request.birth < 0) {
        chosen = request;
        break;
      }
      if (chosen && request.weight < chosen.weight) chosen = request;
    }
    if (!chosen) return;
    chosen.birth = birth;
    chosen.life = life;
    chosen.position.copyFrom(position);
    chosen.drift.copyFrom(drift);
    chosen.r = color.r;
    chosen.g = color.g;
    chosen.b = color.b;
    // Lights that are renewed in every frame shine steadily. The others are flashes.
    const { glare } = this.frame;
    chosen.intensity = life > STEADY ? intensity * glare : intensity;
    chosen.flicker = flicker * glare;
    chosen.weight = Infinity;
  }

  update(): void {
    const { now, eye, lightPlaces, lightColors } = this.frame;
    for (const request of this.requests) {
      request.weight = 0;
      if (request.birth < 0) continue;
      const x = (now - request.birth) / request.life;
      if (x >= 1) {
        request.birth = -1;
        continue;
      }
      if (x < 0) continue;
      place(request, now);
      request.weight = strength(request, now) / (Vector3.DistanceSquared(at, eye) + 100);
    }
    this.ranking.sort(byWeight);
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const light = this.lights[i];
      const request = this.ranking[i];
      if (!light || !request) continue;
      const intensity = request.weight > 0 ? strength(request, now) : 0;
      const k = i * 4;
      if (intensity > 0) {
        place(request, now);
        light.position.copyFrom(at);
        light.diffuse.set(request.r, request.g, request.b);
        light.specular.set(request.r, request.g, request.b);
        light.range = Math.sqrt(intensity / FAINTEST);
        lightPlaces[k] = at.x;
        lightPlaces[k + 1] = at.y;
        lightPlaces[k + 2] = at.z;
      }
      light.intensity = intensity;
      lightColors[k] = request.r * intensity;
      lightColors[k + 1] = request.g * intensity;
      lightColors[k + 2] = request.b * intensity;
    }
  }

  clear(): void {
    for (const request of this.requests) request.birth = -1;
  }

  dispose(): void {
    for (const light of this.lights) light.dispose();
  }
}

function place(request: LightRequest, now: number): void {
  const age = now - request.birth;
  at.set(
    request.position.x + request.drift.x * age,
    request.position.y + request.drift.y * age,
    request.position.z + request.drift.z * age,
  );
}

function strength(request: LightRequest, now: number): number {
  const age = now - request.birth;
  const left = 1 - age / request.life;
  const flutter =
    1 - request.flicker * (0.5 + 0.3 * Math.sin(age * 71) + 0.2 * Math.sin(age * 113 + 1));
  return request.intensity * left * left * flutter;
}

const byWeight = (a: LightRequest, b: LightRequest): number => b.weight - a.weight;
const at = new Vector3();
