import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { leadPointToRef } from './ballistics';
import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import { dampFactor, lookRotationToRef, rotateToRef, upToRef } from './mathUtils';
import { PartModel } from './PartModel';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';
import type { World } from './World';

const SMALL: readonly ColliderShape[] = [
  { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: 3 },
];

/** Drifting beacon that aliens and their missiles take for the player. */
export class Decoy extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 130, isVital: true }]);
  readonly shapes = SMALL;
  readonly boundingRadius = 4;

  constructor(private secondsLeft: number) {
    super('decoy', 'player');
  }

  step(world: World, dt: number): void {
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );
    this.velocity.scaleInPlace(1 - dampFactor(2.5, dt));
    this.secondsLeft -= dt;
    if (this.secondsLeft <= 0) world.destroy(this);
  }
}

const ESCORT_GUN: WeaponDef = { ...PLAYER_WEAPONS.pulseCannon, damage: 4 };

/** Small wingman that flies beside the ship and shoots at the selected target. */
export class EscortDrone extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 60, isVital: true }]);
  readonly shapes = SMALL;
  readonly boundingRadius = 3.2;
  private cooldown = 0.4;

  constructor(
    private readonly owner: Entity & { readonly targetId: number },
    private readonly side: number,
    private secondsLeft: number,
  ) {
    super('escort_drone', 'player');
  }

  step(world: World, dt: number): void {
    this.secondsLeft -= dt;
    if (this.secondsLeft <= 0 || !this.owner.isAlive) {
      world.destroy(this);
      return;
    }
    rotateToRef(place.set(this.side * 17, 4, 3), this.owner.rotation, place);
    place.addInPlace(this.owner.position).subtractInPlace(this.position);
    const share = dampFactor(0.16, dt);
    this.velocity.addInPlaceFromFloats(
      (this.owner.velocity.x + place.x * 3 - this.velocity.x) * share,
      (this.owner.velocity.y + place.y * 3 - this.velocity.y) * share,
      (this.owner.velocity.z + place.z * 3 - this.velocity.z) * share,
    );
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );

    this.cooldown -= dt;
    const target = world.entity(this.owner.targetId);
    if (!target?.isAlive) {
      Quaternion.SlerpToRef(this.rotation, this.owner.rotation, share, this.rotation);
      return;
    }
    if (!leadPointToRef(this.position, ESCORT_GUN.speed, target.position, target.velocity, aim)) {
      return;
    }
    aim.subtractInPlace(this.position);
    const distance = aim.length();
    aim.scaleInPlace(1 / Math.max(distance, 1));
    lookRotationToRef(aim, upToRef(this.owner.rotation, up), attitude);
    Quaternion.SlerpToRef(this.rotation, attitude, dampFactor(0.12, dt), this.rotation);
    if (this.cooldown > 0 || distance > 1000) return;
    this.cooldown = 0.22;
    world.projectiles.fire(
      ESCORT_GUN,
      'player',
      this.id,
      this.position,
      aim.scaleInPlace(ESCORT_GUN.speed),
      ESCORT_GUN.damage,
    );
  }
}

const place = new Vector3();
const aim = new Vector3();
const up = new Vector3();
const attitude = new Quaternion();
