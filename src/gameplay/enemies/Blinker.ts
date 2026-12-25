import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { lookRotationToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule } from './shapes';

/** Seconds during which the place of arrival already glows. */
const ARRIVAL_SECONDS = 0.7;

/** Chapter 8. Jumps through space: a glow shows where it will come out. */
export class Blinker extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 140, isVital: true }]);
  readonly shapes = [capsule('hull', [0, 0, -5], [0, 0, 5], 2.8)];
  readonly boundingRadius = 8;
  override scrap = 11;
  /** Where it will appear, while a jump is under way. */
  arrival: Vector3 | null = null;
  protected readonly flight = { speed: 190, turnRate: 1.9, thrustResponse: 0.5 };
  private jumpClock = 2.5;
  private arrivalClock = 0;
  private volley = 0;
  private shotClock = 0;
  private damageTaken = 0;

  constructor() {
    super('alien_blinker');
  }

  override onDamaged(damage: { amount: number }): void {
    this.damageTaken += damage.amount;
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    if (this.arrival) {
      this.velocity.scaleInPlace(0.9);
      this.arrivalClock -= dt;
      if (this.arrivalClock > 0) return;
      this.jump(world, this.arrival, prey.position);
      this.arrival = null;
      return;
    }
    prey.position.subtractToRef(this.position, course);
    const distance = course.length();
    this.fly(world, course, distance > 300 ? this.flight.speed : 70, dt);

    this.shotClock -= dt;
    if (this.volley > 0 && this.shotClock <= 0 && this.facing(prey.position) > 0.93) {
      this.volley--;
      this.shotClock = 0.13;
      this.fireAt(world, ALIEN_WEAPONS.riftBolt, NOSE, prey, 0.02);
    }
    this.jumpClock -= dt;
    // Under fire it leaves early.
    if (this.jumpClock > 0 && this.damageTaken < 30) return;
    this.damageTaken = 0;
    this.jumpClock = world.rng.range(3.2, 5) * world.director.pause;
    this.arrivalClock = ARRIVAL_SECONDS;
    const around = new Vector3(
      world.rng.gaussian(),
      world.rng.gaussian() * 0.6,
      world.rng.gaussian(),
    );
    around.normalize().scaleInPlace(world.rng.range(230, 420));
    // Relative to where the prey will be, so it never arrives inside a wake.
    this.arrival = prey.position.add(prey.velocity.scale(ARRIVAL_SECONDS)).addInPlace(around);
  }

  private jump(world: World, to: Vector3, face: Vector3): void {
    face.subtractToRef(to, course).normalize();
    lookRotationToRef(course, Vector3.UpReadOnly, this.rotation);
    this.teleport(to, this.rotation);
    course.scaleToRef(90, this.velocity);
    this.volley = 6;
    this.shotClock = 0.35;
    world.events.emit('abilityUsed', {
      entityId: this.id,
      ability: 'blink',
      position: to.clone(),
    });
  }
}

const NOSE = new Vector3(0, 0, 6);
const course = new Vector3();
