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
  private legTime = 0;
  private readonly goal = new Vector3();

  constructor() {
    super('alien_courier');
  }

  /** Next rock to slip past: the chase should lead through the belt, not away from it. */
  private chooseGoal(world: World): void {
    this.legTime = world.rng.range(5, 8);
    forwardToRef(this.rotation, side).scaleInPlace(1300).addInPlace(this.position);
    const rocks = world.obstacles.near(side, 900).filter(({ radius }) => radius > 12);
    if (rocks.length > 0) {
      const rock = world.rng.pick(rocks);
      const pass = new Vector3(world.rng.gaussian(), world.rng.gaussian(), world.rng.gaussian());
      pass.normalize().scaleInPlace(rock.radius + 55);
      this.goal.copyFrom(rock.position).addInPlace(pass);
      return;
    }
    // Out in the open: back to where the rocks are.
    this.goal.set(
      world.rng.gaussian() * 900,
      world.rng.gaussian() * 250,
      world.rng.gaussian() * 900,
    );
  }

  protected think(world: World, dt: number): void {
    this.time += dt;
    const { player } = world;
    const gap = player ? Vector3.Distance(player.position, this.position) : 1000;
    // Rubber band: it stays in sight without ever being easy.
    const speed = this.flight.speed * clamp(1.95 - gap / 1300, 0.7, 1.75);
    this.legTime -= dt;
    this.goal.subtractToRef(this.position, direction);
    if (this.legTime <= 0 || direction.lengthSquared() < 160 * 160) {
      this.chooseGoal(world);
      this.goal.subtractToRef(this.position, direction);
    }
    direction.normalize();
    direction.addInPlace(
      rightToRef(this.rotation, side).scaleInPlace(Math.sin(this.time * 1.9) * 0.5),
    );
    direction.addInPlace(
      upToRef(this.rotation, side).scaleInPlace(Math.cos(this.time * 1.4) * 0.35),
    );
    this.fly(world, direction, speed, dt);
  }
}

const direction = new Vector3();
const side = new Vector3();
