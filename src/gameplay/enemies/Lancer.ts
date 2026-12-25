import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Chapter 5. Sniper: stands far off and draws a red line before each shot. */
export class Lancer extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 170, isVital: true },
    { id: 'lens', toughness: 55, overflow: 0.6 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -8], [0, 0, 7], 2.4),
    sphere('lens', [0, 0, 10.5], 2.2),
  ];
  readonly boundingRadius = 13;
  override scrap = 11;
  protected readonly flight = { speed: 150, turnRate: 1.3, thrustResponse: 0.9 };
  private reload = 2.5;
  private aiming = 0;
  private side = 1;

  constructor() {
    super('alien_lancer');
    this.surface = 'crystal';
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    this.reload -= dt;
    this.aiming = Math.max(0, this.aiming - dt);
    if (this.aiming > 0) {
      // Holds still while the line is out: the moment to hit back.
      this.fly(world, course, 12, dt);
      return;
    }
    course.scaleInPlace(clamp((distance - 1050) / 350, -1, 1) / distance);
    course.addInPlace(rightToRef(this.rotation, sideways).scaleInPlace(this.side * 0.8));
    this.fly(world, course, this.flight.speed, dt);
    if (this.reload > 0 || distance > 1700 || this.parts.countBroken(['lens'])) return;
    if (!world.director.requestAttack(this.id, world.time, world.time + 2)) return;

    this.reload = world.rng.range(4.5, 6.5) * world.director.pause;
    this.side = -this.side;
    this.aiming = world.director.warningTime(1.5) + 0.3;
    const direction = prey.position.subtract(this.position).normalize();
    announceBeam(
      world,
      { owner: this, damage: 45, kind: 'laser', warning: 1.5 },
      { kind: 'beam', origin: this.position.clone(), direction, length: 2600, radius: 4.5 },
      {
        lockBefore: 0.4,
        track: (shape) => {
          shape.origin.copyFrom(this.position);
          // Leads the prey a little, so flying straight on is the one wrong answer.
          prey.position.addToRef(prey.velocity.scaleToRef(0.35, sideways), shape.direction);
          shape.direction.subtractInPlace(shape.origin).normalize();
        },
      },
    );
  }
}

const course = new Vector3();
const sideways = new Vector3();
