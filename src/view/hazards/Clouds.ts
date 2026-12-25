import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Storm } from '@/gameplay/hazards/Storm';
import type { StormCloud } from '@/gameplay/hazards/Storm';
import { damp } from '@/gameplay/mathUtils';
import { CloudKind } from '@/vfx/CloudVolumes';

import type { HazardContext, HazardView } from './HazardContext';

/** Seconds in which a cloud gathers or dissolves. */
const FADE = 0.9;

interface Shown {
  position: Vector3;
  radius: number;
  presence: number;
  seed: number;
  charge: number;
  power: number;
  source: StormCloud | null;
  isPresent: boolean;
}

/** Dense banks of fog (chapter 2) and thunderheads (chapter 7), as volumes one flies into. */
export class Clouds implements HazardView {
  private readonly shown = new Map<object, Shown>();
  private isFirst = true;

  constructor(private readonly context: HazardContext) {}

  update(_now: number, dt: number): void {
    const { world, volumes } = this.context;
    for (const cloud of this.shown.values()) cloud.isPresent = false;
    if (world.visibility) {
      for (const bank of world.visibility.banks) this.meet(bank, bank, null);
    }
    for (const hazard of world.hazards) {
      if (!(hazard instanceof Storm)) continue;
      for (const cloud of hazard.clouds) this.meet(cloud, cloud, cloud);
    }
    for (const [key, cloud] of this.shown) {
      const wanted = cloud.isPresent ? 1 : 0;
      // What is there when the mission begins has always been there.
      cloud.presence = this.isFirst && dt === 0 ? wanted : damp(cloud.presence, wanted, FADE, dt);
      if (!cloud.isPresent && cloud.presence < 0.01) {
        this.shown.delete(key);
        continue;
      }
      if (cloud.source) {
        cloud.charge = damp(cloud.charge, cloud.source.charge, 0.25, dt);
        const wantedPower = cloud.source.isStriking && cloud.isPresent ? 1 : 0;
        cloud.power = damp(cloud.power, wantedPower, wantedPower ? 0.35 : 0.12, dt);
      }
      const spec = volumes.clouds.next();
      if (!spec) break;
      spec.position.copyFrom(cloud.position);
      spec.radius = cloud.radius;
      spec.kind = cloud.source ? CloudKind.Storm : CloudKind.Fog;
      spec.seed = cloud.seed;
      spec.charge = cloud.charge;
      spec.power = cloud.power;
      spec.presence = cloud.presence;
      spec.tint.copyFrom(cloud.source ? THUNDER : FOG);
    }
    if (this.shown.size > 0) this.isFirst = false;
  }

  private meet(
    key: object,
    { position, radius }: { position: Vector3; radius: number },
    source: StormCloud | null,
  ): void {
    let cloud = this.shown.get(key);
    if (!cloud) {
      const seed = 1 + ((this.shown.size * 7.13 + Math.abs(position.x + position.z) * 0.017) % 40);
      const charge = source?.charge ?? 0;
      cloud = { position, radius, presence: 0, seed, charge, power: 0, source, isPresent: true };
      this.shown.set(key, cloud);
    }
    cloud.isPresent = true;
  }
}

const FOG = new Color3(0.92, 0.97, 1);
const THUNDER = new Color3(0.44, 0.42, 0.54);
