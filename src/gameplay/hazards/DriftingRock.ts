import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Hazard } from '../Hazard';
import type { Obstacle } from '../ObstacleField';
import type { World } from '../World';

export interface DriftPlan {
  position: Vector3;
  radius: number;
  velocity: Vector3;
  /** Metres of radius that it loses per second. */
  wear?: number;
  /** It never gets smaller than this. */
  leastRadius?: number;
}

/**
 * A giant rock that the stream carries along. It is an ordinary obstacle that happens to move,
 * so shots, ships and shadows treat it like any other. It is no danger by itself: whoever it
 * catches up with is only pushed along.
 */
export class DriftingRock implements Hazard {
  readonly kind = 'driftingRock';
  isActive = true;
  readonly obstacle: Obstacle;
  /** Place at the step before, for a smooth picture. */
  readonly previousPosition: Vector3;
  readonly velocity: Vector3;
  isMoving = false;
  private readonly wear: number;
  private readonly leastRadius: number;

  constructor(world: World, plan: Readonly<DriftPlan>) {
    const { position, radius, velocity, wear = 0, leastRadius = 60 } = plan;
    this.velocity = velocity.clone();
    this.wear = wear;
    this.leastRadius = leastRadius;
    this.previousPosition = position.clone();
    this.obstacle = {
      id: world.takeId(),
      position: position.clone(),
      rotation: Quaternion.RotationYawPitchRoll(0.7, 1.9, 0.4),
      radius,
      shapes: null,
      surface: 'rock',
      variant: 4,
      toughness: Infinity,
    };
    world.obstacles.add(this.obstacle);
  }

  step(world: World, dt: number): void {
    const { obstacle, velocity, previousPosition } = this;
    previousPosition.copyFrom(obstacle.position);
    if (!this.isMoving) return;
    if (!world.obstacles.all.has(obstacle.id)) {
      this.isActive = false;
      return;
    }
    world.obstacles.remove(obstacle.id);
    obstacle.position.addInPlaceFromFloats(velocity.x * dt, velocity.y * dt, velocity.z * dt);
    obstacle.radius = Math.max(this.leastRadius, obstacle.radius - this.wear * dt);
    world.obstacles.add(obstacle);
  }
}
