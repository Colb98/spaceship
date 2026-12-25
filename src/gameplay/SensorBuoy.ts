import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Phantom } from './enemies/Phantom';
import { sphere } from './enemies/shapes';
import { Entity } from './Entity';
import { PartModel } from './PartModel';
import type { World } from './World';

const TRIGGER_RANGE = 150;
const SWEEP_SECONDS = 9;
const RECHARGE_SECONDS = 16;
/** Metres around the buoy in which no cloak holds. */
export const SENSOR_RANGE = 950;

/** Friendly buoy: a ship that flies past sets off a sweep that tears every cloak around it. */
export class SensorBuoy extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 260, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 6)];
  readonly boundingRadius = 8;
  private sweeping = 0;
  private recharge = 0;

  constructor(position: Vector3) {
    super('prop_sensor', 'player');
    this.teleport(position);
  }

  get isSweeping(): boolean {
    return this.sweeping > 0;
  }

  get isReady(): boolean {
    return this.isAlive && this.sweeping <= 0 && this.recharge <= 0;
  }

  step(world: World, dt: number): void {
    this.recharge = Math.max(0, this.recharge - dt);
    if (this.sweeping > 0) {
      this.sweeping -= dt;
      if (this.sweeping <= 0) this.recharge = RECHARGE_SECONDS;
      this.sweep(world);
      return;
    }
    const { player } = world;
    if (this.recharge > 0 || !player?.isAlive) return;
    if (Vector3.Distance(player.position, this.position) > TRIGGER_RANGE) return;
    this.sweeping = SWEEP_SECONDS;
    world.events.emit('abilityUsed', {
      entityId: this.id,
      ability: 'sensorSweep',
      position: this.position.clone(),
    });
  }

  private sweep(world: World): void {
    for (const entity of world.entities) {
      if (entity.faction !== 'alien') continue;
      if (Vector3.Distance(entity.position, this.position) > SENSOR_RANGE) continue;
      world.visibility?.reveal(entity.id, 0.5);
      // The light of the sweep tears a cloak just like a hit does.
      if (entity instanceof Phantom) entity.onDamaged();
    }
  }
}
