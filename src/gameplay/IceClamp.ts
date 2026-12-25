import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { sphere } from './enemies/shapes';
import { Entity } from './Entity';
import { rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

const GROW_SECONDS = 2.2;

/** Block of ice frozen onto a hull. It holds the ship until it is shot off. */
export class IceClamp extends Entity {
  readonly parts: PartModel;
  shapes;
  /** 0 to 1 while the block grows, for the view. */
  growth = 0;

  constructor(
    private readonly host: Entity,
    /** Place on the host, in its local space. */
    private readonly seat: Vector3,
    readonly boundingRadius: number,
    toughness: number,
  ) {
    super('ice_clamp', 'neutral');
    this.surface = 'ice';
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.shapes = [sphere('hull', [0, 0, 0], boundingRadius)];
    rotateToRef(seat, host.rotation, this.position).addInPlace(host.position);
    this.rotation.copyFrom(host.rotation);
  }

  step(world: World, dt: number): void {
    if (!this.host.isAlive) {
      world.destroy(this);
      return;
    }
    this.growth = Math.min(1, this.growth + dt / GROW_SECONDS);
    rotateToRef(this.seat, this.host.rotation, place).addInPlace(this.host.position);
    this.position.copyFrom(place);
    this.velocity.copyFrom(this.host.velocity);
  }
}

const place = new Vector3();
