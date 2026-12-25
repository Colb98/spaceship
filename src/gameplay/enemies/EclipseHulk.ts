import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import { smoothstep } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';

const NOTHING: readonly ColliderShape[] = [];
const FALL_SPEED = 115;
/** Seconds after which time has all but stopped for her, as seen from here. */
const FREEZE_SECONDS = 52;
/** Share of its speed at which her time still passes then. */
const SLOWEST = 0.012;

/**
 * What is left of Eclipse. It falls towards the black hole, first fast and then ever slower,
 * because time runs slower the deeper it gets. Seen from here it never arrives.
 */
export class EclipseHulk extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1, isVital: true, armour: 1 }]);
  readonly shapes = NOTHING;
  readonly boundingRadius = 470;
  /** Pace of her time, from 1 down to nearly 0. For the view: her fires slow down with it. */
  pace = 1;
  private age = 0;
  private readonly spin = Quaternion.RotationYawPitchRoll(0.0011, 0.0006, 0.0016);

  constructor(
    eclipse: Entity,
    private readonly toHole: Vector3,
  ) {
    super('boss_eclipse_hulk', 'neutral');
    this.teleport(eclipse.position, eclipse.rotation);
    this.isUntouchable = true;
  }

  step(_world: World, dt: number): void {
    this.age += dt;
    this.pace = 1 - (1 - SLOWEST) * smoothstep(4, FREEZE_SECONDS, this.age);
    const speed = FALL_SPEED * smoothstep(0, 9, this.age) * this.pace;
    this.toHole.scaleToRef(speed, this.velocity);
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );
    Quaternion.SlerpToRef(Quaternion.Identity(), this.spin, this.pace, turn);
    this.rotation.multiplyInPlace(turn).normalize();
  }
}

const turn = new Quaternion();
