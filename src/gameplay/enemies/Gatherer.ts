import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from '../Entity';
import { damp } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Metres from the hull of its victim at which the claws reach. */
const REACH = 26;
/** Damage per second to whatever it takes apart. */
const BITE = 4;
const BITE_INTERVAL = 0.5;
/** Seconds that a fright lasts after the last hit. */
const FRIGHT = 6;

/**
 * Chapter 1. The scavengers of chapter 6 at their daily work: slow, unarmed, and so busy with
 * taking something apart that they only notice the pilot once they are hit. Then they lumber
 * away, still an easy catch. Something to learn on between practice drones and real fighters.
 */
export class Gatherer extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 95, isVital: true },
    { id: 'engine', toughness: 60, overflow: 0.8 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -4], [0, 0, 6], 3.2),
    sphere('engine', [0, 0.5, -7], 2.8),
  ];
  readonly boundingRadius = 10.5;
  override scrap = 6;
  protected readonly flight = { speed: 70, turnRate: 0.75, thrustResponse: 1.4 };
  private readonly slot = new Vector3();
  private clock = 0;
  private fright = 0;
  private biteClock = 0;

  /** `victim` is what it takes apart: a buoy, a station. */
  constructor(
    private readonly victim: Entity,
    index: number,
  ) {
    super('alien_scavenger');
    this.clock = index * 2.1;
  }

  /** Its claws are at work. */
  get isGathering(): boolean {
    return this.fright <= 0 && this.gapTo(this.victim) < REACH * 1.6;
  }

  override onDamaged(): void {
    this.fright = FRIGHT;
  }

  protected think(world: World, dt: number): void {
    this.clock += dt;
    this.fright = Math.max(0, this.fright - dt);
    const { victim } = this;
    if (this.fright > 0 && world.player) {
      // Away from the pilot, in a lazy curve.
      this.position.subtractToRef(world.player.position, course).normalize();
      course.addInPlaceFromFloats(0.5 * Math.sin(this.clock * 0.6), 0.25, 0);
      this.fly(world, course, this.flight.speed * 1.35, dt);
      return;
    }
    // Slowly round and round the thing, nose towards it.
    const turn = this.clock * 0.16;
    this.slot.set(Math.sin(turn), 0.35 * Math.sin(this.clock * 0.23), Math.cos(turn));
    this.slot.scaleInPlace(victim.boundingRadius + REACH).addInPlace(victim.position);
    this.slot.subtractToRef(this.position, course);
    const gap = course.length();
    if (gap > 60) {
      this.fly(world, course, this.flight.speed, dt);
      return;
    }
    const drift = course.scaleInPlace(0.5);
    victim.position.subtractToRef(this.position, look);
    this.fly(world, look, 0, dt);
    this.velocity.set(
      damp(this.velocity.x, drift.x, 0.6, dt),
      damp(this.velocity.y, drift.y, 0.6, dt),
      damp(this.velocity.z, drift.z, 0.6, dt),
    );
    this.bite(world, dt);
  }

  private bite(world: World, dt: number): void {
    this.biteClock += dt;
    if (this.biteClock < BITE_INTERVAL || this.victim.faction !== 'player') return;
    this.biteClock = 0;
    if (!this.victim.isAlive) return;
    this.victim.position.subtractToRef(this.position, look).normalize();
    const at = look.scale(9).addInPlace(this.position);
    const amount = BITE * BITE_INTERVAL;
    world.damageEntity(
      this.victim,
      'hull',
      amount,
      'kinetic',
      at,
      look.scale(-1),
      look.clone(),
      this.id,
    );
  }

  private gapTo(entity: Entity): number {
    return Vector3.Distance(entity.position, this.position) - entity.boundingRadius;
  }
}

const course = new Vector3();
const look = new Vector3();
