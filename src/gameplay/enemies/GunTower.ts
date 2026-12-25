import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { leadPointToRef } from '../ballistics';
import type { Entity } from '../Entity';
import { clamp, forwardToRef, rotateToRef, unrotateToRef, upToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { Emplacement } from './Emplacement';
import { capsule, sphere } from './shapes';

export interface GunTowerOptions {
  /** Lowest angle over its own ground the barrels reach, radians. */
  minElevation?: number;
  /** Largest angle to either side of its front, radians. All round without it. */
  traverse?: number;
  range?: number;
  toughness?: number;
}

/** Height of the gun over the ground. */
const GUN_HEIGHT = 11;
/** Turn rate of the barrels: whoever crosses in front of them fast enough is never hit. */
const SLEW_RATE = 0.85;
const LOOK_INTERVAL = 0.25;

/**
 * Chapter 9. Gun tower of the fortress ring. Its barrels neither reach down to the ground nor
 * behind its back: every tower has a blind side, and the plates of the fortress are full of
 * them for whoever flies low.
 */
export class GunTower extends Emplacement {
  readonly parts: PartModel;
  readonly shapes = [
    capsule('hull', [0, 2, 0], [0, 9, 0], 6.5),
    sphere('hull', [0, GUN_HEIGHT, 1], 6),
  ];
  readonly boundingRadius = 19;
  override scrap = 3;
  readonly minElevation: number;
  readonly traverse: number;
  readonly range: number;
  /** Where the barrels point, in local space. For the view. */
  readonly barrels = new Vector3(0, 0.3, 1).normalize();
  /** Asleep it does not shoot: an alarm wakes it. */
  isAwake = true;

  private clock: number;
  private burst = 0;
  private lookClock = 0;
  private hasView = false;

  constructor({
    minElevation = 0.21,
    traverse = Math.PI,
    range = 950,
    toughness = 230,
  }: GunTowerOptions = {}) {
    super('alien_turret');
    this.minElevation = minElevation;
    this.traverse = traverse;
    this.range = range;
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.clock = 1;
  }

  /** World position of the gun. */
  get muzzle(): Vector3 {
    return rotateToRef(GUN, this.rotation, new Vector3()).addInPlace(this.position);
  }

  /** Whether the barrels can point at a place at all. */
  covers(point: Vector3): boolean {
    rotateToRef(GUN, this.rotation, local).addInPlace(this.position);
    point.subtractToRef(local, local);
    const distance = local.length();
    if (distance > this.range) return false;
    unrotateToRef(local, this.rotation, local);
    if (Math.asin(clamp(local.y / Math.max(distance, 1), -1, 1)) < this.minElevation) return false;
    return Math.abs(Math.atan2(local.x, local.z)) <= this.traverse;
  }

  protected think(world: World, dt: number): void {
    if (!this.isAwake) return;
    const prey = this.findPrey(world);
    this.clock -= dt;
    this.lookClock -= dt;
    if (!prey) return;
    if (this.lookClock <= 0) {
      this.lookClock = LOOK_INTERVAL;
      this.hasView = this.covers(prey.position) && isInSight(world, this.muzzle, prey);
    }
    if (!this.hasView) {
      this.burst = 0;
      return;
    }
    const gun = this.muzzle;
    const weapon = ALIEN_WEAPONS.alienBolt;
    if (!leadPointToRef(gun, weapon.speed, prey.position, prey.velocity, aim)) return;
    aim.subtractInPlace(gun).normalize();
    unrotateToRef(aim, this.rotation, aim);
    const angle = Math.acos(clamp(Vector3.Dot(aim, this.barrels), -1, 1));
    const share = angle < 1e-3 ? 1 : Math.min(1, (SLEW_RATE * dt) / angle);
    Vector3.LerpToRef(this.barrels, aim, share, this.barrels);
    this.barrels.normalize();
    if (this.clock > 0 || angle > 0.09) return;
    if (this.burst === 0) {
      if (!world.director.requestAttack(this.id, world.time, world.time + 1.6)) {
        this.clock = 0.4;
        return;
      }
      this.burst = 5;
    }
    this.burst--;
    this.clock = this.burst === 0 ? world.rng.range(1.5, 2.3) * world.director.pause : 0.15;
    this.shoot(world, gun, prey);
  }

  private shoot(world: World, gun: Vector3, prey: Entity): void {
    const weapon = ALIEN_WEAPONS.alienBolt;
    const error = 0.018 * world.director.aimError;
    rotateToRef(this.barrels, this.rotation, aim);
    aim.addInPlaceFromFloats(
      world.rng.gaussian() * error,
      world.rng.gaussian() * error,
      world.rng.gaussian() * error,
    );
    aim.normalize();
    const { damage, speed, id } = weapon;
    const course = aim.scale(speed);
    world.projectiles.fire(weapon, this.faction, this.id, gun, course, damage, prey.id);
    world.events.emit('shotFired', {
      shooterId: this.id,
      faction: this.faction,
      weapon: id,
      position: gun,
      direction: aim.clone(),
    });
  }
}

/** True when neither rock nor wall stands between a gun and its prey. */
export function isInSight(world: World, gun: Vector3, prey: Entity): boolean {
  const hit = world.sweep(gun, prey.position, 0.5, 'alien');
  return !hit || hit.entity === prey;
}

/** Front of an emplacement, for barrels and dishes. */
export function frontOf(entity: Entity): Vector3 {
  return forwardToRef(entity.rotation, new Vector3());
}

/** Distance of a point over the plane an emplacement stands on. */
export function heightOver(entity: Entity, point: Vector3): number {
  upToRef(entity.rotation, local);
  return Vector3.Dot(local, point) - Vector3.Dot(local, entity.position);
}

const GUN = new Vector3(0, GUN_HEIGHT, 0);
const local = new Vector3();
const aim = new Vector3();
