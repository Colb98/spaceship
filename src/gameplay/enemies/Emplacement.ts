import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { lookRotationToRef, upToRef } from '../mathUtils';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';

/** Machine of the aliens that is bolted to its place: guns, projectors, anchors. */
export abstract class Emplacement extends EnemyShip {
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };

  /** Sets it down with its foot towards the ground: `up` points away from what it stands on. */
  settle(position: Vector3, up: Vector3, front: Vector3 = Vector3.Forward()): this {
    // The attitude follows from up and front, of which only up is exact.
    Vector3.CrossToRef(up, front, right);
    if (right.lengthSquared() < 1e-6) Vector3.CrossToRef(up, Vector3.RightReadOnly, right);
    Vector3.CrossToRef(right.normalize(), up, forward);
    lookRotationToRef(forward.normalize(), up, attitude);
    this.teleport(position, attitude);
    return this;
  }

  /** Direction away from the ground. */
  get up(): Vector3 {
    return upToRef(this.rotation, new Vector3());
  }

  override step(world: World, dt: number): void {
    if (this.stunned > 0) this.stunned -= dt;
    else this.think(world, dt);
  }
}

const right = new Vector3();
const forward = new Vector3();
const attitude = new Quaternion();
