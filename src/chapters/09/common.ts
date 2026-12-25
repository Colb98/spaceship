import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { GunTower } from '@/gameplay/enemies/GunTower';
import type { GunTowerOptions } from '@/gameplay/enemies/GunTower';
import { FortPlate } from '@/gameplay/FortPlate';
import type { World } from '@/gameplay/World';

export const t = (vi: string, en: string): Text => ({ vi, en });

/** A plate of the fortress with gun towers at the given places on its upper side. */
export function buildPlate(
  world: World,
  position: Vector3,
  up: Vector3,
  towers: readonly (readonly [x: number, z: number])[],
  options: GunTowerOptions = {},
): { plate: FortPlate; towers: GunTower[] } {
  const plate = world.spawn(new FortPlate(position, up));
  return {
    plate,
    towers: towers.map(([x, z]) =>
      world.spawn(new GunTower(options).settle(plate.top(x, z), plate.up)),
    ),
  };
}
