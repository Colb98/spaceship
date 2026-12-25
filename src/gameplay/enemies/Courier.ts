import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import { clamp, forwardToRef, rightToRef, upToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';

const SHAPES: readonly ColliderShape[] = [
  {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(0, 0, -5),
    to: new Vector3(0, 0, 6),
    radius: 2.8,
  },
];

/** Fast runaway that weaves along a course through the belt and never fights back. */
export class Courier extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 780, isVital: true }]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 9;
  override scrap = 24;
  protected readonly flight = { speed: 190, turnRate: 1.1, thrustResponse: 0.9 };
  private time = 0;

  constructor() {
    super('alien_courier');
  }

  protected think(world: World, dt: number): void {
    this.time += dt;
    const { player } = world;
    const gap = player ? Vector3.Distance(player.position, this.position) : 1000;
    // Rubber band: it stays in sight without ever being easy.
    const speed = this.flight.speed * clamp(1.95 - gap / 1300, 0.7, 1.75);
    // One large loop through the belt, so the chase never leaves the mission area.
    const turn = this.time * 0.075;
    direction.set(
      Math.sin(turn * 2.1) * 0.9 + Math.sin(turn),
      Math.sin(turn * 5) * 0.35,
      Math.cos(turn),
    );
    direction.addInPlace(
      rightToRef(this.rotation, side).scaleInPlace(Math.sin(this.time * 1.9) * 0.5),
    );
    direction.addInPlace(
      upToRef(this.rotation, side).scaleInPlace(Math.cos(this.time * 1.4) * 0.35),
    );
    if (direction.lengthSquared() < 0.01) forwardToRef(this.rotation, direction);
    this.fly(world, direction, speed, dt);
  }
}

const direction = new Vector3();
const side = new Vector3();
