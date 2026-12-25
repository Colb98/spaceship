import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { sweepSphere } from './collision';

/**
 * Ball of energy over a piece of ground. Shots from outside die on it, no matter whose; ships
 * pass, and whoever is inside may shoot. So the answer to one is always to fly in.
 */
export class ShieldDome {
  readonly center = new Vector3();
  /** False while it is down: draw nothing. */
  isUp = true;

  constructor(
    /** The machine that projects it. */
    readonly ownerId: number,
    center: Vector3,
    readonly radius: number,
  ) {
    this.center.copyFrom(center);
  }

  contains(point: Vector3): boolean {
    return this.isUp && Vector3.DistanceSquared(point, this.center) < this.radius * this.radius;
  }

  /** Share of the way from `start` to `end` before the shield, -1 when it is not in the way. */
  sweep(start: Vector3, end: Vector3, outNormal: Vector3): number {
    if (!this.isUp || this.contains(start)) return -1;
    return sweepSphere(start, end, this.center, this.radius, outNormal);
  }
}
