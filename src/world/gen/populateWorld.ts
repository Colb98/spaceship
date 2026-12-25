import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { SurfaceKind } from '@/contracts/surfaces';
import type { World } from '@/gameplay/World';

import type { ObstacleMaterial, StarDescription, SystemDescription, Vec3 } from './types';

/** What a hit on an obstacle sounds and sparks like. */
export const MATERIAL_SURFACE: Readonly<Record<ObstacleMaterial, SurfaceKind>> = {
  rock: 'rock',
  ice: 'ice',
  crystal: 'crystal',
  wreck: 'metal',
};

/** Adds the solid bodies and obstacles of a system to the simulation. */
export function populateWorld(world: World, description: SystemDescription): void {
  for (const { id, position, radius } of description.planets) {
    world.bodies.push({ id, position: toVector3(position), radius });
  }
  const addStar = (star: StarDescription, id: string): void => {
    world.bodies.push({ id, position: toVector3(star.position), radius: star.radius });
  };
  addStar(description.star, 'star');
  if (description.star.companion) addStar(description.star.companion, 'star-companion');

  for (const obstacle of description.obstacles) {
    const { rotation } = obstacle;
    world.obstacles.add({
      id: world.takeId(),
      position: toVector3(obstacle.position),
      rotation: new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
      radius: obstacle.radius,
      shapes: null,
      surface: MATERIAL_SURFACE[obstacle.material],
      variant: obstacle.variant,
      toughness: obstacle.toughness,
    });
  }
}

function toVector3({ x, y, z }: Vec3): Vector3 {
  return new Vector3(x, y, z);
}
