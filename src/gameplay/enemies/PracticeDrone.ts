import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartModel } from '../PartModel';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule } from './shapes';

/**
 * Chapter 1. A target of our own firing range: flies to and fro on a straight line and never
 * shoots back. The first thing a new pilot follows with the crosshair.
 */
export class PracticeDrone extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 40, isVital: true }]);
  readonly shapes = [capsule('hull', [0, 0, -4], [0, 0, 5], 3.4)];
  readonly boundingRadius = 8.5;
  override scrap = 1;
  protected readonly flight = { speed: 60, turnRate: 0.9, thrustResponse: 0.8 };
  private isOnWayBack = false;

  constructor(
    private readonly from: Vector3,
    private readonly to: Vector3,
    /** Metres per second. */
    private readonly pace: number,
  ) {
    super('practice_drone');
  }

  protected think(world: World, dt: number): void {
    const goal = this.isOnWayBack ? this.from : this.to;
    goal.subtractToRef(this.position, course);
    if (course.length() < 30) this.isOnWayBack = !this.isOnWayBack;
    this.fly(world, course, this.pace, dt);
  }
}

const course = new Vector3();
