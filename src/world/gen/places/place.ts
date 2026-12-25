import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { SurfaceKind } from '@/contracts/surfaces';
import type { ColliderShape } from '@/gameplay/collision';
import type { World } from '@/gameplay/World';

/** Obstacles with this variant are drawn by the view of their place, not as single pieces. */
export const PLACE_VARIANT = -1;

/** Where a mission puts a place. Places are built around their own origin, along +Z. */
export interface Placement {
  position: Vector3;
  rotation: Quaternion;
}

export const AT_ORIGIN: Readonly<Placement> = {
  position: Vector3.Zero(),
  rotation: Quaternion.Identity(),
};

/** Solid part of a place, in the space of the place. */
export interface PlaceObstacle {
  position: Vector3;
  rotation: Quaternion;
  /** Of the sphere around all shapes. */
  radius: number;
  shapes: ColliderShape[];
  surface: SurfaceKind;
}

export function toWorld(placement: Readonly<Placement>, local: Vector3): Vector3 {
  return local.applyRotationQuaternion(placement.rotation).addInPlace(placement.position);
}

/** Adds the solid parts of a place to the simulation. Returns their ids, in order. */
export function addPlaceObstacles(
  world: World,
  placement: Readonly<Placement>,
  obstacles: readonly PlaceObstacle[],
): number[] {
  return obstacles.map((obstacle) => {
    const id = world.takeId();
    world.obstacles.add({
      id,
      position: toWorld(placement, obstacle.position),
      rotation: placement.rotation.multiply(obstacle.rotation),
      radius: obstacle.radius,
      shapes: obstacle.shapes,
      surface: obstacle.surface,
      variant: PLACE_VARIANT,
      toughness: Infinity,
    });
    return id;
  });
}

/** Radius around the origin that contains all shapes. */
export function boundingRadius(shapes: readonly ColliderShape[]): number {
  let radius = 0;
  for (const shape of shapes) {
    if (shape.kind === 'sphere') radius = Math.max(radius, shape.center.length() + shape.radius);
    else if (shape.kind === 'capsule') {
      const far = Math.max(shape.from.length(), shape.to.length());
      radius = Math.max(radius, far + shape.radius);
    } else {
      const { center, half } = shape;
      radius = Math.max(
        radius,
        Math.hypot(
          Math.abs(center.x) + half.x,
          Math.abs(center.y) + half.y,
          Math.abs(center.z) + half.z,
        ),
      );
    }
  }
  return radius;
}
