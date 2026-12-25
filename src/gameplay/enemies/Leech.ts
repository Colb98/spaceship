import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';

import { rotateToRef, unrotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { PlayerShip } from '../PlayerShip';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { sphere } from './shapes';

const DRAIN_PER_SECOND = 7;
const BITE_SECONDS = 1.1;

/**
 * Chapter 6. Clings to the hull, drinks fuel and gnaws at the part it sits on. A dodge roll
 * shakes it off; so does an EMP.
 */
export class Leech extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 40, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 2.6)];
  readonly boundingRadius = 2.8;
  override scrap = 3;
  isAttached = false;
  protected readonly flight = { speed: 265, turnRate: 2.4, thrustResponse: 0.45 };
  private readonly seat = new Vector3();
  private bite = 0;
  private dazed = 0;

  constructor() {
    super('alien_leech');
  }

  override step(world: World, dt: number): void {
    const { player } = world;
    if (!this.isAttached || !player?.isAlive || this.stunned > 0) {
      this.isAttached = false;
      super.step(world, dt);
      return;
    }
    rotateToRef(this.seat, player.rotation, this.position).addInPlace(player.position);
    this.rotation.copyFrom(player.rotation);
    this.velocity.copyFrom(player.velocity);
    if (player.flight.isDodging) {
      this.isAttached = false;
      this.dazed = 1.6;
      rotateToRef(this.seat, player.rotation, course).normalize();
      this.velocity.copyFrom(course).scaleInPlace(140);
      // Being flung off hurts: two rolls get rid of it for good.
      world.damageEntity(this, 'hull', 22, 'collision', this.position, course, course, player.id);
      return;
    }
    player.flight.fuel = Math.max(0, player.flight.fuel - DRAIN_PER_SECOND * dt);
    this.bite -= dt;
    if (this.bite > 0) return;
    this.bite = BITE_SECONDS;
    const part = SHIP_PARTS[this.id % (SHIP_PARTS.length - 1)] ?? 'hull';
    course.copyFrom(this.seat).normalize();
    world.damageEntity(player, part, 6, 'corrosive', this.position, course, course, this.id);
  }

  protected think(world: World, dt: number): void {
    this.dazed = Math.max(0, this.dazed - dt);
    const prey = this.findPrey(world);
    if (!prey) return;
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    const eta = distance / this.flight.speed;
    course.addInPlace(prey.velocity.scaleToRef(eta * 0.8, seat));
    if (this.dazed > 0) course.scaleInPlace(-1);
    // Slow at the end, so that it can be shot off the approach.
    const rush = distance > 160 ? 1.25 : 0.9;
    this.fly(world, course, prey.velocity.length() * 0.5 + this.flight.speed * rush, dt);
    if (!(prey instanceof PlayerShip) || this.dazed > 0 || prey.isUntouchable) return;
    if (distance > 13) return;
    this.isAttached = true;
    // The first bite comes fast: a warning to roll now.
    this.bite = 0.25;
    this.position.subtractToRef(prey.position, seat);
    unrotateToRef(seat, prey.rotation, this.seat).normalize().scaleInPlace(4.4);
  }
}

const course = new Vector3();
const seat = new Vector3();
